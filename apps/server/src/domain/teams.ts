/** Invented teams and players, so simulated statistics are never attached to real people. */
export interface Squad {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  /** Eleven names in batting order. The last six can bowl; the second keeps wicket. */
  readonly players: readonly string[];
}

const SQUADS: readonly [Squad, Squad, Squad, Squad] = [
  {
    id: 'comets',
    name: 'Coastal Comets',
    shortName: 'CC',
    players: [
      'Aarav Tideman',
      'Kiran Saltwala',
      'Devan Marlow',
      'Ishaan Reefkar',
      'Rohit Anchorji',
      'Neel Harbourne',
      'Tarun Wavekar',
      'Vikram Shoalan',
      'Samir Driftwal',
      'Yash Lagoonia',
      'Imran Coveski',
    ],
  },
  {
    id: 'falcons',
    name: 'Desert Falcons',
    shortName: 'DF',
    players: [
      'Kabir Dunesh',
      'Arjun Mirajkar',
      'Zain Sandhurst',
      'Pranav Oasisth',
      'Dhruv Cactuswala',
      'Farhan Talonji',
      'Manav Sirocco',
      'Rehan Quillari',
      'Jatin Scorchwal',
      'Omkar Featherly',
      'Nikhil Duskin',
    ],
  },
  {
    id: 'mavericks',
    name: 'Monsoon Mavericks',
    shortName: 'MM',
    players: [
      'Advait Raindrop',
      'Lakshya Cloudwin',
      'Harsh Thundarkar',
      'Tejas Puddleson',
      'Varun Drizzleja',
      'Ritesh Galewala',
      'Sahil Umbrano',
      'Mohit Stormley',
      'Gaurav Mistrikar',
      'Ayaan Floodgate',
      'Parth Bolton-Rao',
    ],
  },
  {
    id: 'hawks',
    name: 'Himalayan Hawks',
    shortName: 'HH',
    players: [
      'Reyansh Peakman',
      'Uday Glacierwal',
      'Tenzin Ridgeway',
      'Karan Snowdekar',
      'Ansh Summitra',
      'Bhavesh Cliffton',
      'Rudra Avalani',
      'Siddharth Pinewala',
      'Lobsang Craggs',
      'Naveen Frostier',
      'Eshan Valleykar',
    ],
  },
];

/** All teams and players, for telling a name from an unknown word. */
export const EVERY_NAME: readonly string[] = SQUADS.flatMap(({ name, players }) => [
  name,
  ...players,
]);

const [comets, falcons, mavericks, hawks] = SQUADS;
const PAIRINGS: readonly (readonly [Squad, Squad])[] = [
  [comets, falcons],
  [mavericks, hawks],
  [hawks, comets],
  [falcons, mavericks],
  [mavericks, comets],
  [hawks, falcons],
];

export interface Fixture {
  readonly battingFirst: Squad;
  readonly bowlingFirst: Squad;
}

/** The same run always gives the same teams, so a restarted server needs no extra saved state. */
export function fixtureFor(run: number): Fixture {
  const pairing = PAIRINGS[(run - 1) % PAIRINGS.length];
  if (!pairing) throw new RangeError('A run is counted from 1.');
  const [battingFirst, bowlingFirst] = pairing;
  return { battingFirst, bowlingFirst };
}

export function squadById(id: string): Squad {
  const squad = SQUADS.find((candidate) => candidate.id === id);
  if (!squad) throw new RangeError(`Unknown team: ${id}`);
  return squad;
}

export function keeperOf(squad: Squad): string {
  return squad.players[1] ?? '';
}

export function bowlersOf(squad: Squad): readonly string[] {
  return squad.players.slice(5);
}
