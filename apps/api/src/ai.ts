export interface AiExecutionResult {
  response: string;
  inputTokens: number;
  outputTokens: number;
}

export interface AiProviderAdapter {
  run(prompt: string): Promise<AiExecutionResult>;
}

export class OpenAiCompatibleAdapter implements AiProviderAdapter {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly model: string
  ) {}

  async run(prompt: string): Promise<AiExecutionResult> {
    const base = this.baseUrl.replace(/\/+$/, "");
    const response = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${this.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: "system", content: "You are a senior frontend engineer. Review only the supplied text. Return concise, actionable guidance." },
          { role: "user", content: prompt }
        ],
        temperature: 0.2
      }),
      signal: AbortSignal.timeout(60_000)
    });
    if (!response.ok) {
      throw new Error(`AI provider returned HTTP ${response.status}`);
    }
    const data = await response.json() as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error("AI provider returned no response");
    return {
      response: content,
      inputTokens: data.usage?.prompt_tokens ?? Math.ceil(prompt.length / 4),
      outputTokens: data.usage?.completion_tokens ?? Math.ceil(content.length / 4)
    };
  }
}
