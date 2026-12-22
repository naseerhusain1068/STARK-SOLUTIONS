import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Mic, MicOff, Send, Trash2, Volume2, VolumeX } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { HoloCore } from './HoloCore.tsx';
import type { TutorMessageItem } from '../types.ts';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

const GREETING_TEXT =
  'Good evening. Welcome to STARK SOLUTIONS. Your personalized learning environment is ready. How may I assist you today?';

const TOPICS = [
  'General',
  'Programming',
  'Artificial Intelligence',
  'Machine Learning',
  'Data Science',
  'Mathematics',
  'Computer Science',
];

const QUICK_PROMPTS = [
  'Explain gradient descent in simple language with an analogy',
  'Give me a worked Python example of a hash map lookup',
  'Generate a 3-question quiz on transformer self-attention',
  'Build a 7-day exam preparation strategy for Machine Learning',
];

export function StarkAiView() {
  const [messages, setMessages] = useState<TutorMessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState('');
  const [topicContext, setTopicContext] = useState('General');
  const [error, setError] = useState<string | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);

  useEffect(() => {
    authFetch('/api/tutor/messages')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.messages)) setMessages(data.messages);
      })
      .catch(() => {
        setError('Unable to load previous conversation history.');
      })
      .finally(() => setLoading(false));

    return () => {
      window.speechSynthesis?.cancel();
      recognitionRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const speakText = (text: string) => {
    if (!voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.slice(0, 1200));
    utterance.rate = 1.02;
    utterance.pitch = 0.96;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  };

  const stopSpeech = () => {
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  };

  const toggleVoiceInput = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setError('Speech recognition is not supported in this browser. Please type your question.');
      return;
    }

    setError(null);
    const rec = new Ctor();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => {
      setListening(false);
    };
    rec.onend = () => {
      setListening(false);
    };
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;
    setInput('');
    setSending(true);
    setError(null);

    try {
      const res = await authFetch('/api/tutor/chat', {
        method: 'POST',
        body: JSON.stringify({ message: content, topicContext }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'STARK AI could not respond.');
      setMessages((prev) => [...prev, json.userMessage, json.assistantMessage]);
      speakText(json.assistantMessage.content);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach STARK AI.');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage();
  };

  const handleClear = async () => {
    stopSpeech();
    try {
      const res = await authFetch('/api/tutor/messages', { method: 'DELETE' });
      if (res.ok) setMessages([]);
    } catch {
      setError('Could not clear conversation.');
    }
  };

  const coreState = sending ? 'thinking' : listening ? 'listening' : speaking ? 'speaking' : 'idle';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[calc(100vh-140px)]">
      {/* Holographic Assistant Presence Panel */}
      <aside className="lg:col-span-4 glass-panel rounded-2xl p-6 flex flex-col items-center justify-between gap-6">
        <div className="w-full flex items-center justify-between">
          <div>
            <h1 className="font-display text-xl font-semibold text-[#F5FAFF]">STARK AI</h1>
            <p className="text-xs text-[#8FA9C4]">Personal Academic Tutor</p>
          </div>
          <button
            onClick={() => {
              if (voiceEnabled) stopSpeech();
              setVoiceEnabled((v) => !v);
            }}
            className={`p-2 rounded-lg border transition-colors cursor-pointer ${
              voiceEnabled
                ? 'border-[#00E5FF]/40 text-[#00E5FF] bg-[#00E5FF]/10'
                : 'border-[#8FA9C4]/20 text-[#8FA9C4]'
            }`}
            title={voiceEnabled ? 'Disable spoken replies' : 'Enable spoken replies'}
            aria-label={voiceEnabled ? 'Disable spoken replies' : 'Enable spoken replies'}
          >
            {voiceEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
        </div>

        <div className="py-4 flex flex-col items-center gap-4">
          <HoloCore size={196} activeState={coreState} />
          <p className="text-xs font-medium tracking-[0.06em] text-[#00E5FF]">
            {sending
              ? 'Synthesizing explanation...'
              : listening
                ? 'Listening to voice input...'
                : speaking
                  ? 'Speaking response...'
                  : 'Ready to assist'}
          </p>
        </div>

        <div className="w-full space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs text-[#8FA9C4]">Active Subject Context</span>
            <select
              value={topicContext}
              onChange={(e) => setTopicContext(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#050B16] border border-[#00E5FF]/25 text-sm text-[#F5FAFF] focus:outline-none focus:border-[#00E5FF]"
            >
              {TOPICS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-2">
            <p className="text-xs text-[#8FA9C4]">Suggested Prompts</p>
            <div className="space-y-1.5">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => void sendMessage(p)}
                  disabled={sending}
                  className="w-full text-left px-3 py-2 rounded-lg bg-[#050B16]/80 border border-[#00E5FF]/12 text-xs text-[#8FA9C4] hover:text-[#F5FAFF] hover:border-[#00E5FF]/40 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {messages.length > 0 && (
            <button
              onClick={() => void handleClear()}
              className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-lg border border-[#8FA9C4]/20 text-xs text-[#8FA9C4] hover:text-red-300 hover:border-red-400/35 transition-colors cursor-pointer"
            >
              <Trash2 size={14} />
              Clear Conversation
            </button>
          )}
        </div>
      </aside>

      {/* Conversation Stream */}
      <section className="lg:col-span-8 glass-panel rounded-2xl flex flex-col overflow-hidden min-h-[540px]">
        <div className="flex-1 overflow-y-auto p-6 space-y-5 max-h-[65vh] lg:max-h-[70vh]">
          {loading ? (
            <p className="text-sm text-[#8FA9C4]">Loading tutor history...</p>
          ) : (
            <>
              {messages.length === 0 && (
                <div className="max-w-2xl rounded-2xl bg-[#050B16]/75 border border-[#00E5FF]/20 p-5 space-y-2">
                  <p className="text-xs font-medium text-[#00E5FF]">STARK AI</p>
                  <p className="text-sm text-[#F5FAFF] leading-relaxed">{GREETING_TEXT}</p>
                </div>
              )}

              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3.5 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-[#007BFF]/25 border border-[#00E5FF]/35 text-[#F5FAFF]'
                        : 'bg-[#050B16]/80 border border-[#00E5FF]/15 text-[#F5FAFF]'
                    }`}
                  >
                    <p className="text-[11px] font-medium text-[#00E5FF] mb-1">
                      {msg.role === 'user' ? 'You' : 'STARK AI'} · {msg.topicContext}
                    </p>
                    <div>{msg.content}</div>
                  </div>
                </div>
              ))}

              {sending && (
                <div className="flex justify-start">
                  <div className="rounded-2xl px-4 py-3 bg-[#050B16]/80 border border-[#00E5FF]/20 text-sm text-[#8FA9C4]">
                    Formulating response...
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </>
          )}
        </div>

        {error && (
          <div className="mx-6 mb-2 px-3.5 py-2 rounded-lg bg-red-500/10 border border-red-400/35 text-xs text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-4 border-t border-[#00E5FF]/15 bg-[#050B16]/60 flex items-center gap-3">
          <button
            type="button"
            onClick={toggleVoiceInput}
            className={`p-3 rounded-lg border transition-colors cursor-pointer shrink-0 ${
              listening
                ? 'bg-[#00E5FF] text-[#050B16] border-[#00E5FF]'
                : 'border-[#00E5FF]/25 text-[#00E5FF] hover:bg-[#00E5FF]/10'
            }`}
            title={listening ? 'Stop voice capture' : 'Speak your question'}
            aria-label={listening ? 'Stop voice capture' : 'Speak your question'}
          >
            {listening ? <MicOff size={18} /> : <Mic size={18} />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask STARK AI to explain a concept, create examples, or quiz you..."
            className="flex-1 px-4 py-2.5 rounded-lg bg-[#0B1424] border border-[#00E5FF]/20 text-sm text-[#F5FAFF] placeholder:text-[#8FA9C4]/55 focus:outline-none focus:border-[#00E5FF]"
          />

          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#00E5FF] text-[#050B16] text-sm font-semibold hover:bg-[#45ECFF] transition-colors cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
          >
            <Send size={15} />
            Send
          </button>
        </form>
      </section>
    </div>
  );
}
