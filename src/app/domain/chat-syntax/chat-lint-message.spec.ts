import type { ChatDiagnostic } from '@axe/domain/chat-syntax/chat-lint';
import { lintFindingText } from '@axe/domain/chat-syntax/chat-lint-message';

describe('lintFindingText', () => {
  const messages: Record<string, string> = {
    'feature.chat.lint.ref.unknownKept': '「{{name}}」はありません',
    'feature.chat.lint.res.unknownStatus': '{{piece}}に「{{name}}」がありません',
    'feature.chat.lint.nearName': '。「{{name}}」のことですか？',
    'feature.chat.lint.via': '「{{name}}」の中：{{finding}}',
  };
  const translate = (key: string, params?: Record<string, string | number>) =>
    (messages[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(params?.[name] ?? ''));
  const found = (extra: Partial<ChatDiagnostic>): ChatDiagnostic => ({
    from: 0,
    to: 4,
    severity: 'warning',
    code: 'ref.unknownKept',
    params: { name: '攻撃力' },
    ...extra,
  });

  it('says a finding by its code and what it names', () => {
    expect(lintFindingText(found({}), translate)).toBe('「攻撃力」はありません');
  });

  it('adds the name it was most likely meant as', () => {
    expect(lintFindingText(found({ nearName: '攻撃' }), translate)).toBe(
      '「攻撃力」はありません。「攻撃」のことですか？'
    );
  });

  it('tells one found in what a reference brings in as found in it, by the reference’s name', () => {
    const inside = found({ code: 'res.unknownStatus', params: { name: '気力', piece: '戦士' }, via: '攻撃' });
    expect(lintFindingText(inside, translate)).toBe('「攻撃」の中：戦士に「気力」がありません');
    expect(lintFindingText(found({ via: '呼ぶ', nearName: '攻撃' }), translate)).toBe(
      '「呼ぶ」の中：「攻撃力」はありません。「攻撃」のことですか？'
    );
  });
});
