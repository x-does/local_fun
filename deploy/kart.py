#!/usr/bin/env python3
"""HP operator client. No secrets in command arguments or repository files."""
import argparse, json, os, re, subprocess, sys
from pathlib import Path
from urllib.request import Request, urlopen

SSH=['ssh','-F',str(Path.home()/'.config/oracle-ssh/config'),'oracle-prod','sudo','-n','/usr/local/sbin/kart']
REPO='x-does/local_fun'

def call(*args):
    args=list(map(str,args))
    if not all(re.fullmatch('[a-z0-9:-]+',a) for a in args): raise ValueError('Bad argument')
    return json.loads(subprocess.check_output(SSH+args))

def api(path,body=None):
    raw=subprocess.check_output(['git','credential','fill'],input=f'protocol=https\nhost=github.com\npath={REPO}.git\n\n',text=True)
    token=next(l[9:] for l in raw.splitlines() if l.startswith('password='))
    request=Request('https://api.github.com/repos/'+REPO+'/'+path,data=json.dumps(body).encode() if body else None,headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'})
    with urlopen(request,timeout=20) as res: return json.load(res)

def build(sha):
    if not re.fullmatch('[0-9a-f]{40}',sha): raise ValueError('Invalid SHA')
    with subprocess.Popen(['git','archive',sha],stdout=subprocess.PIPE) as archive:
        subprocess.run(SSH+['build',sha],stdin=archive.stdout,check=True,stdout=sys.stderr)
        if archive.wait(): raise ValueError('Archive failed')

def request(pr):
    spec=api(f'pulls/{pr}')
    if spec['state']!='open' or spec['head']['repo']['full_name']!=REPO: raise ValueError('Expected open, trusted same-repository PR')
    sha=spec['head']['sha']
    subprocess.run(['git','fetch','origin',f'refs/pull/{pr}/head'],check=True)
    build(sha)
    return call('request',pr,sha)

def checked_main():
    sha=api('commits/main')['sha']
    runs=api(f'actions/workflows/ci.yml/runs?branch=main&event=push&head_sha={sha}')['workflow_runs']
    if not runs or runs[0]['conclusion']!='success':
        raise ValueError('main needs successful CI')
    return sha

def reconcile():
    # The operator installs this reviewed client outside all PR worktrees.
    try: call('monitor')
    except subprocess.CalledProcessError:
        title='Kart environment monitor needs attention'
        if not any(i['title']==title for i in api('issues?state=open&labels=regression&per_page=100')):
            api('issues',dict(title=title,labels=['deployment','regression','P1-high'],body='Check the protected dashboard and operator service logs. Confirm release identity, database health, disk space and active containers.'))
        raise
    state=call('status')
    reservations={v['pr']:v for k,v in state.items() if k.startswith('dev')}
    reservations.update({v['pr']:v for v in state['queue']})
    for pr,v in reservations.items():
        if api(f'pulls/{pr}')['state']=='closed': call('release',pr)
    for item in api('issues?labels=dev-request&state=open&per_page=100'):
        if 'pull_request' not in item: continue
        pr=item['number']; spec=api(f'pulls/{pr}'); head=spec['head']; current=reservations.get(pr,{})
        if head['repo'] is None or head['repo']['full_name']!=REPO: continue
        if spec['user']['login'] not in ('x-does','SavuSavu'): continue
        if current.get('revision')==head['sha']: continue
        # A persistent label must not continuously recreate an expired lease.
        mark=Path('leases')/str(pr); mark.parent.mkdir(exist_ok=True)
        if not current and mark.exists() and mark.read_text()==head['sha']: continue
        request(pr); mark.write_text(head['sha'])
    sha=api('commits/main')['sha']
    if sha==state['checker'] or state.get('st',{}).get('revision')==sha: return
    if checked_main()!=sha: return
    subprocess.run(['git','fetch','origin','main'],check=True)
    if not subprocess.run(['git','merge-base','--is-ancestor',state['checker'],sha]).returncode:
        build(sha)
        if api('commits/main')['sha']==sha: call('stage',sha)

def main():
    cli=argparse.ArgumentParser(); actions=cli.add_subparsers(dest='cmd',required=True)
    for action in ['request','pin','unpin','release','reset','renew']:
        actions.add_parser(action).add_argument('pr',type=int)
    for action in ['status','stage','sync']: actions.add_parser(action)
    for action in ['promote','rollback']:
        p=actions.add_parser(action);p.add_argument('revision');p.add_argument('digest');p.add_argument('version')
    a=cli.parse_args()
    if a.cmd=='sync': return reconcile()
    if a.cmd=='request': result=request(a.pr)
    elif a.cmd=='stage':
        sha=checked_main(); subprocess.run(['git','fetch','origin','main'],check=True);build(sha);result=call('stage',sha)
    elif a.cmd in ('promote','rollback'):
        if not re.fullmatch(r'v\d+\.\d+\.\d+',a.version): raise ValueError('Expected vX.Y.Z')
        if a.cmd=='promote' and a.revision!=checked_main(): raise ValueError('Recheck staging against main')
        if not sys.stdin.isatty() or input('Owner approval: enter the full approved SHA to update production: ')!=a.revision: sys.exit('Cancelled')
        result=call(a.cmd,a.revision,a.digest)
        api('releases',dict(tag_name=a.version,target_commitish=a.revision,generate_release_notes=True,body='Verified production image ID: '+a.digest))
    elif a.cmd=='status': result=call('status')
    else: result=call(a.cmd,a.pr)
    print(json.dumps(result,indent=2))

if __name__=='__main__': main()
