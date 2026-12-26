# From issue to release

For runnable commands, how to test changes before a PR, and how to resume another thread's work, see [T3 Code playbook](docs/T3.md).

1. Pick a GitHub issue with testable criteria, scope and priority. Use `fix/43-tilt`, `feature/44-garage` or `infra/46-routing` on a fresh checkout. Open a draft PR early. Keep experimental work separate.
2. With Node 22 and Chromium installed run `npm ci`, `npm test`, `npm run build`, `bash tests/integration.sh` on a free loopback port 13100. The harness starts a fresh guest server per suite. Integration tests exercise private rooms, public matches, LAN, split screen, controllers, garages and arcade. Never run these against production.
3. Use `python3 deploy/kart.py request PR_NUMBER` on HP for a trusted branch. Publish the slot URL without the password. `node tests/environments.mjs` verifies the dashboard and active protected routes on HP. Remove test reservations with `release PR_NUMBER`.
4. Require passing `verify`, a current base, resolved conversations and approval from an independent reviewer. Agents can merge once those requirements hold. Squash with the issue reference. Check the linked issue and staging SHA before release. See [operations](docs/OPERATIONS.md).
