import { vi } from 'vitest';

// Поддельный POST /api/assistant для тестов помощника: настоящий hashbrown читает настоящий
// SSE-поток с событиями AG-UI, подменён только сам fetch. Каждый вызов fetch — это FakeRequest:
// тест шлёт в него события по одному и сам решает, когда ответ закончится.

export type AgUiEvent = Record<string, unknown> & { type: string };

export interface AgUiBody {
  threadId: string;
  runId: string;
  messages: {
    role: string;
    content?: string;
    toolCalls?: unknown[];
    toolCallId?: string;
  }[];
  tools?: unknown[];
}

export class FakeRequest {
  readonly body: AgUiBody;
  readonly headers: Headers;
  readonly signal: AbortSignal;
  private controller!: ReadableStreamDefaultController<Uint8Array>;
  private readonly started = new Set<string>();
  private closed = false;
  private readonly encoder = new TextEncoder();
  readonly response: Response;

  constructor(
    readonly url: string,
    init: RequestInit,
  ) {
    this.body = JSON.parse(init.body as string) as AgUiBody;
    this.headers = new Headers(init.headers);
    this.signal = init.signal as AbortSignal;
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        this.controller = controller;
      },
    });
    this.signal.addEventListener('abort', () => {
      this.closed = true;
      try {
        this.controller.error(new DOMException('aborted', 'AbortError'));
      } catch {
        // поток уже закрыт
      }
    });
    this.response = new Response(stream, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    });
    this.event({ type: 'RUN_STARTED', threadId: this.body.threadId, runId: this.body.runId });
  }

  get aborted(): boolean {
    return this.signal.aborted;
  }

  // Роль и содержимое сообщений, которые ушли серверу (без системного).
  get sent(): { role: string; content?: string }[] {
    return this.body.messages
      .filter((message) => message.role !== 'system')
      .map(({ role, content }) => ({ role, content }));
  }

  // Всё тело запроса одной строкой: для проверок «в запросе нет …».
  get raw(): string {
    return JSON.stringify(this.body);
  }

  event(event: AgUiEvent): this {
    if (this.closed) return this;
    this.controller.enqueue(this.encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    return this;
  }

  // Кусок текста сообщения ассистента; сообщение открывается при первом куске.
  text(delta: string, id = 'a'): this {
    const messageId = `${this.body.runId}:${id}`;
    if (!this.started.has(id)) {
      this.started.add(id);
      this.event({ type: 'TEXT_MESSAGE_START', messageId, role: 'assistant' });
    }
    return this.event({ type: 'TEXT_MESSAGE_CONTENT', messageId, delta });
  }

  endText(id = 'a'): this {
    return this.event({ type: 'TEXT_MESSAGE_END', messageId: `${this.body.runId}:${id}` });
  }

  // Вызов инструмента: аргументы приходят кусками, как у настоящей модели.
  toolCall(id: string, name: string, args: unknown): this {
    const json = JSON.stringify(args);
    const mid = Math.max(1, Math.floor(json.length / 2));
    this.event({ type: 'TOOL_CALL_START', toolCallId: id, toolCallName: name });
    this.event({ type: 'TOOL_CALL_ARGS', toolCallId: id, delta: json.slice(0, mid) });
    this.event({ type: 'TOOL_CALL_ARGS', toolCallId: id, delta: json.slice(mid) });
    return this.event({ type: 'TOOL_CALL_END', toolCallId: id });
  }

  // Кусок аргументов без конца вызова: модель ещё «пишет» черновик.
  toolCallStart(id: string, name: string, firstChunk = ''): this {
    this.event({ type: 'TOOL_CALL_START', toolCallId: id, toolCallName: name });
    if (firstChunk) this.event({ type: 'TOOL_CALL_ARGS', toolCallId: id, delta: firstChunk });
    return this;
  }

  toolCallArgs(id: string, delta: string): this {
    return this.event({ type: 'TOOL_CALL_ARGS', toolCallId: id, delta });
  }

  toolCallEnd(id: string): this {
    return this.event({ type: 'TOOL_CALL_END', toolCallId: id });
  }

  finish(): this {
    this.event({ type: 'RUN_FINISHED', threadId: this.body.threadId, runId: this.body.runId });
    this.close();
    return this;
  }

  // Ошибка посреди потока: сервер шлёт RUN_ERROR с нейтральным текстом.
  runError(message = 'The assistant is unavailable.'): this {
    this.event({ type: 'RUN_ERROR', message });
    this.close();
    return this;
  }

  // Типичный ответ: один текст до конца.
  reply(...chunks: string[]): this {
    for (const chunk of chunks) this.text(chunk);
    return this.endText().finish();
  }

  private close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.controller.close();
    } catch {
      // уже закрыт или оборван
    }
  }
}

export interface FakeHttpError {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
  // Выполнится, когда сервер «отвечает»: тест меняет мир, пока запрос был в пути.
  onRespond?: () => void;
}

// Что сделать с очередным вызовом fetch: ответить HTTP-ошибкой, бросить сеть или обработать поток.
export type Responder =
  FakeHttpError | { network: true } | ((request: FakeRequest) => void) | undefined;

export class FakeAssistantServer {
  readonly requests: FakeRequest[] = [];
  private readonly script: Responder[] = [];
  // fetch, который подставляется вместо глобального.
  readonly fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const step = this.script.shift();
    if (step && 'network' in step) throw new TypeError('Failed to fetch');
    if (step && 'status' in step) {
      // Ошибка до потока не создаёт FakeRequest, но тело запроса пригодится в проверках.
      this.rejected.push(JSON.parse(init!.body as string) as AgUiBody);
      step.onRespond?.();
      return new Response(JSON.stringify(step.body ?? {}), {
        status: step.status,
        headers: { 'content-type': 'application/json', ...step.headers },
      });
    }
    const request = new FakeRequest(String(input), init!);
    this.requests.push(request);
    step?.(request);
    return request.response;
  });
  // Тела запросов, на которые сервер ответил ошибкой HTTP.
  readonly rejected: AgUiBody[] = [];

  // Очередь ответов: i-й вызов fetch берёт i-й элемент; без элемента поток остаётся открытым.
  respond(...steps: Responder[]): this {
    this.script.push(...steps);
    return this;
  }

  // Число обращений к fetch (в том числе с ошибкой HTTP).
  get calls(): number {
    return this.fetch.mock.calls.length;
  }

  get last(): FakeRequest {
    return this.requests[this.requests.length - 1];
  }
}

// Ждём, пока выполнится условие: hashbrown и RxJS продвигаются микрозадачами и таймерами
// нулевой задержки, реальных пауз в тестах нет.
export async function until(condition: () => boolean, what = 'condition'): Promise<void> {
  for (let i = 0; i < 400; i++) {
    if (condition()) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  throw new Error(`Timed out waiting for: ${what}`);
}

// Даём всему, что уже можно выполнить, выполниться (проверки «ничего не произошло»).
export async function settle(): Promise<void> {
  for (let i = 0; i < 8; i++) await new Promise<void>((resolve) => setTimeout(resolve, 0));
}
