import { Injectable } from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';

@Injectable()
export class ChatService {
  private genai: GoogleGenAI | null = null;
  private modelName: string;

  constructor() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey) {
      this.genai = new GoogleGenAI({ apiKey });
    }
    this.modelName = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  }

  async sendMessage(message: string): Promise<{ reply: string }> {
    if (!this.genai) {
      throw new Error(
        'GEMINI_API_KEY is not set. Add it to environment variables.',
      );
    }

    const text = (message || '').trim();
    if (!text) {
      throw new Error('Message cannot be empty');
    }

    try {
      const response = await this.genai.models.generateContent({
        model: this.modelName,
        contents: text,
      });

      const reply =
        response.text?.trim() || 'No response from the model.';

      return { reply };
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Unknown error from Gemini';
      throw new Error(`Gemini API error: ${msg}`);
    }
  }

  async *streamMessage(message: string): AsyncGenerator<string> {
    if (!this.genai) {
      throw new Error(
        'GEMINI_API_KEY is not set. Add it to environment variables.',
      );
    }

    const text = (message || '').trim();
    if (!text) {
      throw new Error('Message cannot be empty');
    }

    const stream = await this.genai.models.generateContentStream({
      model: this.modelName,
      contents: text,
    });

    for await (const chunk of stream) {
      if (chunk?.text) {
        yield chunk.text;
      }
    }
  }
}
