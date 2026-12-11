// Tóm tắt cuộc họp từ transcript bằng mô hình ngôn ngữ:
//  - anthropic: Claude API (https://api.anthropic.com/v1/messages)
//  - openai: API /chat/completions tương thích OpenAI (OpenAI, Ollama, LM Studio, vLLM…)
// Transcript dài được chia khúc, tóm tắt từng khúc rồi gộp lại (map-reduce).

import { config } from '../config.ts';
import { assertInternal, assertInternalResolved } from './internalOnly.ts';

export interface Summarizer {
  readonly name: string;
  summarize(input: { title: string; conference: string; date: string; transcript: string }): Promise<string>;
}

const SYSTEM = `Bạn là thư ký cuộc họp. Viết biên bản tóm tắt bằng tiếng Việt, ngắn gọn, trung thực với nội dung transcript (transcript được nhận dạng tự động nên có thể sai chính tả hoặc sai từ — hiểu theo ngữ cảnh, không bịa thêm).
Trả về Markdown đúng các mục sau (bỏ mục nào không có nội dung thì ghi "Không có"):
## Tóm tắt
(3–6 câu)
## Ý chính
- …
## Quyết định
- …
## Việc cần làm
- [ ] Việc — người phụ trách (nếu nêu) — hạn (nếu nêu)
## Câu hỏi mở
- …
Khi nhắc tới một ý quan trọng, có thể ghi mốc thời gian [HH:MM:SS] lấy từ transcript. Nếu dòng transcript có tên người nói (vd "[00:01:20] Tên: nội dung"), hãy giữ đúng tên người phát biểu / người phụ trách.`;

const PART_SYSTEM = `Bạn là thư ký cuộc họp. Đây là MỘT PHẦN transcript (nhận dạng tự động, có thể sai từ). Ghi lại bằng tiếng Việt, gạch đầu dòng, đầy đủ các ý, quyết định, việc cần làm (kèm người/hạn nếu có) và mốc thời gian [HH:MM:SS] quan trọng. Không bịa thêm.`;

async function http(url: string, headers: Record<string, string>, body: unknown, label: string): Promise<unknown> {
  await assertInternalResolved(url, label);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10 * 60_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`API tóm tắt trả ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

type Complete = (system: string, user: string) => Promise<string>;

function isOllamaEndpoint(baseUrl: string): boolean {
  try {
    const u = new URL(baseUrl);
    return u.port === '11434' || /ollama/i.test(u.hostname) || /ollama/i.test(u.pathname);
  } catch {
    return false;
  }
}

function anthropic(): { name: string; complete: Complete } {
  const s = config.summary;
  const model = s.model || 'claude-sonnet-4-20250514';
  const url = `${(s.apiUrl || 'https://api.anthropic.com/v1').replace(/\/+$/, '')}/messages`;
  assertInternal(url, 'SUMMARY_PROVIDER=anthropic');
  return {
    name: `Claude ${model}`,
    complete: async (system, user) => {
      if (!s.apiKey) throw new Error('Chưa đặt SUMMARY_API_KEY');
      const j = (await http(
        url,
        { 'x-api-key': s.apiKey, 'anthropic-version': '2023-06-01' },
        {
          model,
          max_tokens: 4096,
          system,
          messages: [{ role: 'user', content: user }],
        },
        'SUMMARY_PROVIDER=anthropic',
      )) as { content?: { type: string; text?: string }[] };
      return (j.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('').trim();
    },
  };
}

function openai(): { name: string; complete: Complete } {
  const s = config.summary;
  // Mặc định: Ollama chạy ngay trên máy recorder
  const model = s.model || 'qwen2.5:7b';
  const base = (s.apiUrl || 'http://127.0.0.1:11434/v1').replace(/\/+$/, '');
  assertInternal(base, 'SUMMARY_API_URL');
  const ollama = isOllamaEndpoint(base);
  return {
    name: `${model} (${new URL(base).host})`,
    complete: async (system, user) => {
      const payload: Record<string, unknown> = {
        model,
        temperature: 0.2,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      };
      if (ollama) {
        // Ollama: đủ ngữ cảnh cho một khúc transcript (mặc định của Ollama chỉ 2–4K token)
        payload.options = { num_ctx: 32768 };
      }
      const j = (await http(
        `${base}/chat/completions`,
        s.apiKey ? { Authorization: `Bearer ${s.apiKey}` } : {},
        payload,
        'SUMMARY_API_URL',
      )) as { choices?: { message?: { content?: string } }[] };
      return (j.choices?.[0]?.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    },
  };
}

/** Chia transcript theo dòng, mỗi khúc tối đa max ký tự. */
function chunks(text: string, max: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const line of text.split('\n')) {
    if (cur && cur.length + line.length + 1 > max) { out.push(cur); cur = ''; }
    cur += (cur ? '\n' : '') + line;
  }
  if (cur) out.push(cur);
  return out;
}

export function createSummarizer(): Summarizer | null {
  const p = config.summary.provider;
  const impl = p === 'anthropic' ? anthropic() : p === 'openai' ? openai() : null;
  if (!impl) return null;
  const max = Math.max(4000, config.summary.maxChars);
  return {
    name: impl.name,
    async summarize({ title, conference, date, transcript }) {
      const head = `Cuộc họp: ${title}\nPhòng: ${conference}\nThời gian: ${date}\n`;
      let body = transcript;
      if (transcript.length > max) {
        const parts = chunks(transcript, max);
        const notes: string[] = [];
        for (let i = 0; i < parts.length; i++) {
          notes.push(`### Phần ${i + 1}/${parts.length}\n${await impl.complete(PART_SYSTEM, `${head}\nTranscript phần ${i + 1}/${parts.length}:\n${parts[i]}`)}`);
        }
        body = `(Ghi chú đã rút gọn từ từng phần transcript)\n${notes.join('\n\n')}`;
      }
      const md = await impl.complete(SYSTEM, `${head}\nTranscript:\n${body}`);
      if (!md) throw new Error('Mô hình không trả về nội dung');
      return md;
    },
  };
}
