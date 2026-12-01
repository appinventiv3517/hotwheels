import { BOT_NAMES, CARS, PERSONALITIES, type Difficulty, type LobbyPlayer, type Personality, Rng, hashString } from '@turbo/shared';

/** Build a deterministic roster of AI opponents for a room. */
export function makeBots(count: number, difficulty: Difficulty, seedKey: string, takenNames: string[]): LobbyPlayer[] {
  const rng = new Rng(hashString(seedKey));
  const names = BOT_NAMES.filter((n) => !takenNames.includes(n));
  const bots: LobbyPlayer[] = [];
  for (let i = 0; i < count; i++) {
    const name = names.splice(rng.int(names.length), 1)[0] ?? `Bot ${i + 1}`;
    const car = CARS[(i + rng.int(CARS.length)) % CARS.length];
    const personality: Personality = PERSONALITIES[(i + rng.int(4)) % 4];
    bots.push({
      id: `bot_${i}`, name, carId: car.id, custom: { ...car.defaults, number: 10 + rng.int(89) },
      ready: true, isHost: false, isBot: true, connected: true, personality, difficulty,
    });
  }
  return bots;
}
