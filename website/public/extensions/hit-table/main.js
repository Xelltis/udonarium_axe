// 判定のしかた。command は振る式、chance は成功する割合（0〜1）、around は表に並べる目標値の幅です。
const WAYS = [
  { name: '1d100で、目標値以下', command: (n) => `1d100<=${n}`, chance: (n) => n / 100, step: 5, start: 50 },
  { name: '1d20で、目標値以上', command: (n) => `1d20>=${n}`, chance: (n) => (21 - n) / 20, step: 1, start: 12 },
  { name: '2d6で、目標値以上', command: (n) => `2d6>=${n}`, chance: chanceOf2d6, step: 1, start: 8 },
];

const at = (id) => document.getElementById(id);
const way = () => WAYS[at('way').value];
const target = () => Number(at('target').value) || 0;

function chanceOf2d6(least) {
  let hits = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= least) hits++;
  return hits / 36;
}

/** 目標値の前後を、成功率と並べます。 */
function draw() {
  const { chance, step } = way();
  const rows = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((by) => {
    const n = target() + by * step;
    const row = document.createElement('tr');
    row.className = by === 0 ? 'now' : '';
    for (const text of [n, `${Math.round(Math.min(1, Math.max(0, chance(n))) * 100)}%`]) {
      const cell = document.createElement('td');
      cell.textContent = text;
      row.append(cell);
    }
    return row;
  });
  at('table').replaceChildren(...rows);
}

/** 振る人の候補を、テーブルにいるコマから作り直します。選んでいた人は、いる限りそのままにします。 */
async function readPieces() {
  const chosen = at('who').value;
  const pieces = await axe.call('list_pieces');
  const choices = [{ id: 'self', name: '自分' }, ...pieces].map(({ id, name }) => new Option(name, id));
  at('who').replaceChildren(...choices);
  at('who').value = choices.some(({ value }) => value === chosen) ? chosen : 'self';
}

at('way').replaceChildren(...WAYS.map(({ name }, index) => new Option(name, index)));
at('way').addEventListener('change', () => {
  at('target').value = way().start;
  draw();
});
at('target').addEventListener('input', draw);
at('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    const { dice } = await axe.call('roll_dice', { command: way().command(target()), as: at('who').value });
    at('said').textContent = dice.map(({ text }) => text).join(' ') || '振りました。結果はチャットに出ます。';
  } catch (error) {
    // 許されていない操作は、ここに来ます。
    at('said').textContent = `振れませんでした：${error.message}`;
  }
});

draw();
readPieces().catch((error) => (at('said').textContent = `コマを読めませんでした：${error.message}`));
axe.onChange(() => readPieces().catch(() => {}));
