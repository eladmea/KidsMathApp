// Number Snake's rules (logic/numberSnake.js).
import { COLS, FOODS, GOAL, HEARTS, LEVELS, ROWS, START_LENGTH, allLabels, done, getLevel, newGame, roundTargets, step, target, tickSeconds, turn, turnToward } from '../src/logic/numberSnake';

function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}
const ABC = 'abcdefghijklmnopqrstuvwxyz'.split('');

// Puts the food with `value` right in front of the head (moving right).
function placeAhead(game, value) {
  const head = game.snake[0];
  game.foods = game.foods.filter((f) => f.value !== value && !(f.x === head.x + 1 && f.y === head.y));
  game.foods.push({ x: head.x + 1, y: head.y, value });
}

describe('Number Snake', () => {
  it('counts by ones, by 2s, 5s or 10s, or ten letters in a row', () => {
    expect(getLevel('nope')).toBe(LEVELS.count);
    expect(roundTargets(LEVELS.count).targets).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (let seed = 1; seed < 20; seed++) {
      const { step: by, targets } = roundTargets(LEVELS.skip, [], seeded(seed));
      expect([2, 5, 10]).toContain(by);
      expect(targets).toHaveLength(GOAL);
      expect(targets.at(-1)).toBe(by * 10);
      const letters = roundTargets(LEVELS.letters, ABC, seeded(seed)).targets;
      expect(letters).toHaveLength(GOAL);
      expect(ABC.join('')).toContain(letters.join(''));
    }
    expect(allLabels(LEVELS.skip)).toContain(100);
    expect(allLabels(LEVELS.letters, ABC)).toHaveLength(26);
  });

  it('starts in the middle with the next one and others on free cells', () => {
    for (let seed = 1; seed < 30; seed++) {
      const game = newGame(LEVELS.count, [], seeded(seed));
      expect(game.snake).toHaveLength(START_LENGTH);
      expect(game.foods).toHaveLength(FOODS);
      expect(game.foods.filter((f) => f.value === 1)).toHaveLength(1);
      game.foods.forEach((f) => {
        expect(f.x >= 0 && f.x < COLS && f.y >= 0 && f.y < ROWS).toBe(true);
        expect(game.snake.some((s) => s.x === f.x && s.y === f.y)).toBe(false);
      });
    }
  });

  it('turns across, never straight back, and toward a tap', () => {
    const game = newGame(LEVELS.count, [], seeded(2));
    expect(turn(game, 'left')).toBe(false);
    expect(turnToward(game, { x: 0, y: 0 })).toBe('up');
    expect(turn(game, 'up')).toBe(true);
    expect(turnToward(game, { x: 0, y: 0 })).toBe('left');
    step(game);
    expect(game.dir).toBe('up');
    expect(game.snake[0]).toEqual({ x: 3, y: 2 });
  });

  it('the next one grows the snake; another shrinks it', () => {
    const game = newGame(LEVELS.count, [], seeded(3));
    placeAhead(game, 1);
    expect(step(game)).toEqual({ type: 'eat', value: 1 });
    expect(game.snake).toHaveLength(START_LENGTH + 1);
    expect(target(game)).toBe(2);
    expect(game.foods.some((f) => f.value === 2)).toBe(true);
    expect(game.clean).toBe(1);
    placeAhead(game, 7);
    expect(step(game)).toEqual({ type: 'wrong', value: 7, want: 2 });
    expect(game.snake).toHaveLength(START_LENGTH);
    expect(game.foods).toHaveLength(FOODS);
    placeAhead(game, 2);
    step(game);
    expect(game.clean).toBe(1); // 2 came after a wrong bite
  });

  it('a wall costs a heart and starts the snake again; no hearts ends the round', () => {
    const game = newGame(LEVELS.count, [], seeded(4));
    game.foods = [];
    let crashes = 0;
    for (let i = 0; i < 200 && !done(game); i++) if (step(game).type === 'crash') crashes++;
    expect(crashes).toBe(HEARTS);
    expect(done(game)).toBe(true);
  });

  it('eating all ten wins, and the snake gets faster', () => {
    const game = newGame(LEVELS.skip, [], seeded(5));
    const slow = tickSeconds(game);
    let last;
    for (let i = 0; i < GOAL; i++) {
      game.snake = [{ x: 3, y: 3 }, { x: 2, y: 3 }];
      game.dir = 'right';
      placeAhead(game, target(game));
      last = step(game);
    }
    expect(last.type).toBe('won');
    expect(game.clean).toBe(GOAL);
    expect(tickSeconds(game)).toBeLessThan(slow);
  });
});
