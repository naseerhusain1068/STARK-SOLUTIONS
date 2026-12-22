import { GoogleGenAI } from '@google/genai';

export const ai = new GoogleGenAI({
  apiKey: process.env['GEMINI_API_KEY'],
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export const DEFAULT_TEXT_MODEL = 'gemini-helium';

export interface GeneratedQuestion {
  questionText: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
}

export async function generateTutorReply(params: {
  prompt: string;
  topicContext?: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  studentLevel?: string;
  weakTopics?: string[];
}): Promise<string> {
  const weakSummary =
    params.weakTopics && params.weakTopics.length > 0
      ? `The student currently needs extra support in: ${params.weakTopics.join(', ')}.`
      : 'No weak topics flagged yet.';

  const systemInstruction = [
    'You are STARK AI, the intelligent personal learning tutor inside STARK SOLUTIONS (StudyAI).',
    'Adopt a composed, articulate, precise, and encouraging tone inspired by a world-class technical mentor and intelligent laboratory assistant.',
    'Explain concepts clearly with structured reasoning, concrete examples, and short actionable next steps.',
    'Use clean plain-text formatting with headings or bullet lists when helpful. Avoid excessive markdown symbols or emojis.',
    `Student current level: ${params.studentLevel ?? 'Intermediate'}.`,
    `Active focus context: ${params.topicContext ?? 'General'}.`,
    weakSummary,
    'When asked for a quiz, provide 3 clear multiple-choice questions with options A-D and concise answer explanations at the end.',
  ].join(' ');

  const recent = params.history.slice(-8);
  const inputTurns = recent.map((m) => ({
    type: m.role === 'user' ? ('user_input' as const) : ('model_output' as const),
    content: [{ type: 'text' as const, text: m.content }],
  }));

  inputTurns.push({
    type: 'user_input' as const,
    content: [{ type: 'text' as const, text: params.prompt }],
  });

  const interaction = await ai.interactions.create({
    model: DEFAULT_TEXT_MODEL,
    input: inputTurns,
    system_instruction: systemInstruction,
    generation_config: {
      thinking_level: 'low',
    },
    store: false,
  });

  return interaction.output_text?.trim() || 'I processed your request, though no text response was generated. Please try rephrasing your question.';
}

export async function generateQuizQuestions(params: {
  subject: string;
  topic: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  count: number;
  contextText?: string;
}): Promise<GeneratedQuestion[]> {
  const safeCount = Math.min(Math.max(Math.round(params.count), 3), 10);
  const contextClause = params.contextText
    ? `\n\nBase the questions strictly on these study notes:\n"""\n${params.contextText.slice(0, 12000)}\n"""`
    : '';

  const prompt = `Generate exactly ${safeCount} high-quality multiple-choice questions for the subject "${params.subject}", topic "${params.topic}", at "${params.difficulty}" difficulty. Each question must have exactly 4 distinct options, one unambiguously correct answer index (0-3), a clear educational explanation, and a difficulty label matching the question complexity.${contextClause}`;

  const interaction = await ai.interactions.create({
    model: DEFAULT_TEXT_MODEL,
    input: prompt,
    system_instruction:
      'You are an expert university examiner creating rigorous, unambiguous multiple-choice questions. Return strictly valid JSON matching the requested schema.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            questionText: { type: 'string' },
            options: {
              type: 'array',
              items: { type: 'string' },
            },
            correctIndex: { type: 'integer' },
            explanation: { type: 'string' },
            difficulty: { type: 'string' },
          },
          required: ['questionText', 'options', 'correctIndex', 'explanation', 'difficulty'],
        },
      },
    },
  });

  const raw = interaction.output_text?.trim() || '[]';
  const parsed = JSON.parse(raw) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error('AI returned an invalid quiz format.');
  }

  return parsed
    .slice(0, safeCount)
    .map((item) => {
      const q = item as Record<string, unknown>;
      const opts = Array.isArray(q['options']) ? q['options'].map(String).slice(0, 4) : [];
      while (opts.length < 4) opts.push(`Option ${opts.length + 1}`);
      const rawIdx = Number(q['correctIndex']);
      const correctIndex = Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx <= 3 ? rawIdx : 0;
      const diffRaw = String(q['difficulty'] ?? params.difficulty);
      const difficulty: 'Beginner' | 'Intermediate' | 'Advanced' =
        diffRaw === 'Beginner' || diffRaw === 'Advanced' ? diffRaw : 'Intermediate';
      return {
        questionText: String(q['questionText'] ?? 'Question unavailable'),
        options: opts,
        correctIndex,
        explanation: String(q['explanation'] ?? 'Review the core concept to verify this answer.'),
        difficulty,
      };
    });
}

export async function analyzeDocumentWithAI(params: {
  base64Data: string;
  mimeType: string;
  fileName: string;
}): Promise<{ extractedText: string; summary: string }> {
  const isPdf = params.mimeType === 'application/pdf' || params.fileName.toLowerCase().endsWith('.pdf');
  const prompt =
    'Extract the main educational text and key concepts from this study document cleanly, then provide a concise structured summary (5-8 crisp bullet points covering core definitions, formulas, and takeaways).';

  const inputBlocks = isPdf
    ? [
        {
          type: 'document' as const,
          mime_type: 'application/pdf',
          data: params.base64Data,
        },
        { type: 'text' as const, text: prompt },
      ]
    : [
        {
          type: 'text' as const,
          text: `${prompt}\n\nDocument content:\n${Buffer.from(params.base64Data, 'base64').toString('utf-8').slice(0, 24000)}`,
        },
      ];

  const interaction = await ai.interactions.create({
    model: DEFAULT_TEXT_MODEL,
    input: inputBlocks,
    system_instruction:
      'Return valid JSON with two string fields: "extractedText" (a thorough, accurate transcription of the key notes up to 1500 words) and "summary" (a concise executive study summary).',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          extractedText: { type: 'string' },
          summary: { type: 'string' },
        },
        required: ['extractedText', 'summary'],
      },
    },
  });

  const raw = interaction.output_text?.trim() || '{}';
  const parsed = JSON.parse(raw) as { extractedText?: string; summary?: string };
  return {
    extractedText: String(parsed.extractedText ?? '').trim(),
    summary: String(parsed.summary ?? '').trim(),
  };
}

export async function answerQuestionAboutNotes(params: {
  title: string;
  notes: string;
  question: string;
}): Promise<string> {
  const interaction = await ai.interactions.create({
    model: DEFAULT_TEXT_MODEL,
    input: `Document Title: ${params.title}\n\nStudy Material:\n"""\n${params.notes.slice(0, 16000)}\n"""\n\nStudent Question: ${params.question}`,
    system_instruction:
      'You are STARK AI. Answer the student question accurately using the provided study notes. If a detail is not covered in the notes, explicitly state that and give a helpful general clarification.',
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  return interaction.output_text?.trim() || 'No answer could be generated for this note query.';
}

export async function summarizeNotes(params: {
  title: string;
  notes: string;
}): Promise<string> {
  const interaction = await ai.interactions.create({
    model: DEFAULT_TEXT_MODEL,
    input: `Create a high-clarity study summary for "${params.title}" including Key Concepts, Core Definitions, Formulas/Patterns, and Recommended Revision Checklist.\n\nNotes:\n"""\n${params.notes.slice(0, 18000)}\n"""`,
    system_instruction:
      'You are STARK AI. Write crisp, exam-ready summaries structured for fast revision.',
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  return interaction.output_text?.trim() || 'Summary generation returned empty output.';
}
