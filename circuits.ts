export const circuits = [
  { name: "Moonlit Quay", perk: "Slipstream", tip: "Cross the tunnel exit in the center lane for turbo.", tunnel: 345 },
  { name: "Ember Sound", perk: "Afterburner", tip: "Take the left slingshot for a longer landing boost.", tunnel: 444 },
  { name: "Glass Islands", perk: "Crystal drift", tip: "Drift through bends to charge your turbo twice as fast.", tunnel: 501 },
  { name: "Relay Heights", perk: "Twin launch", tip: "Hold drift on the pink strip to launch. One follower can jump for 2 seconds.", tunnel: 516 },
  { name: "Tidal Vault", perk: "Undertow", tip: "Stay between the red lights inside the tunnel. The edges drain speed.", tunnel: 342 },
  { name: "Aurora Knot", perk: "Prism shield", tip: "Take either rift for a five-second shield against pulses.", tunnel: 735 },
];
export const tracks = circuits.map(c => c.name);
