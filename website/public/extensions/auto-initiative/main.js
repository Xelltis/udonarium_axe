const at = (id) => document.getElementById(id);
/** 外したコマの id。コマを読み直しても、外したままにします。 */
const left = new Set();
/** 振った結果。コマの id から引きます。 */
const rolled = new Map();

/** テーブルにいるコマを、チェックの付いた一覧にします。 */
async function readPieces() {
  const pieces = await axe.call('list_pieces');
  const rows = pieces.map(({ id, name }) => {
    const row = document.createElement('li');
    const label = document.createElement('label');
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', value: id, checked: !left.has(id) });
    box.addEventListener('change', () => (box.checked ? left.delete(id) : left.add(id)));
    const result = document.createElement('output');
    result.textContent = rolled.get(id) ?? '';
    label.append(box, name, result);
    row.append(label);
    return row;
  });
  at('pieces').replaceChildren(...rows);
}

/** 1体分を振って、シートに書きます。結果の文の最後の数字を、出目の合計として読みます。 */
async function rollFor(id) {
  const { dice } = await axe.call('roll_dice', { command: at('command').value, as: id });
  const total = /(-?\d+)\D*$/.exec(dice[0]?.text ?? '')?.[1];
  if (total === undefined) throw new Error('結果を読めませんでした');
  await axe.call('set_sheet_value', { piece: id, name: at('item').value, value: total });
  rolled.set(id, total);
}

at('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const chosen = [...document.querySelectorAll('#pieces input:checked')].map(({ value }) => value);
  const troubles = [];
  for (const id of chosen) {
    try {
      await rollFor(id);
    } catch (error) {
      troubles.push(error.message);
    }
  }
  await readPieces();
  const done = chosen.length - troubles.length;
  at('said').textContent = [`${done}体に書き込みました。`, ...new Set(troubles)].join(' ');
});

readPieces().catch((error) => (at('said').textContent = `コマを読めませんでした：${error.message}`));
axe.onChange(() => readPieces().catch(() => {}));
