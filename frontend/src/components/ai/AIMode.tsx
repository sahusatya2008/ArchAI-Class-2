// Full-page ArchAI workspace: local prompt engine chat with understood
// intent chips, suggestions and model-application feedback.

import { useEffect, useRef, useState } from 'react';
import { useStudio } from '../../store/studio';
import { titleCase } from '../../lib/format';
import { Icon } from '../../ui/Icon';

const STARTERS = [
  'Describe my design in detail',
  'Furnish the living room',
  'Make the house 16x11 metres and add a pool',
  'Convert 1200 sq ft to m²',
  'What is the difference between raft and pile foundation?',
  'What if I add solar panels?',
  'Switch the style to Scandinavian and add a rainwater tank',
  'Design a 3-bedroom modern villa with solar and a pool',
];

export function AIMode() {
  const messages = useStudio((s) => s.messages);
  const aiBusy = useStudio((s) => s.aiBusy);
  const sendPrompt = useStudio((s) => s.sendPrompt);
  const resetChat = useStudio((s) => s.resetChat);

  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, aiBusy]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const submit = () => {
    const q = text.trim();
    if (!q || aiBusy) return;
    setText('');
    if (inputRef.current) inputRef.current.style.height = 'auto';
    void sendPrompt(q);
  };

  const ask = (prompt: string) => {
    if (aiBusy) return;
    void sendPrompt(prompt);
  };

  const lastAssistantId = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant') return messages[i].id;
    }
    return null;
  })();

  return (
    <div className="chat-wrap">
      <div className="chat-head">
        <div className="chat-head-left">
          <span className="ai-orb">
            <Icon name="brain" size={21} />
          </span>
          <div>
            <div className="chat-title">ArchAI Studio Copilot</div>
            <div className="chat-sub">Local copilot + architectural engine · edits, assets, maths, Q&amp;A and what-if · 100% on this machine</div>
          </div>
        </div>
        <div className="row">
          <span className="badge badge-ok">
            <Icon name="shieldCheck" size={11} /> Private
          </span>
          <button className="btn btn-ghost btn-sm" onClick={() => resetChat()} disabled={messages.length === 0 || aiBusy}>
            <Icon name="trash" size={13} />
            Clear chat
          </button>
        </div>
      </div>

      <div className="chat-scroll">
        <div className="chat-inner">
          {messages.length === 0 && (
            <div className="ai-hero">
              <div className="ai-hero-orb">
                <Icon name="brain" size={28} />
              </div>
              <h2>What should we design today?</h2>
              <p>
                Talk to ArchAI like a designer: ask it to build or edit the house, furnish rooms with assets, calculate
                areas, costs and conversions, explain architecture, or answer anything about your live design. Follow-up
                replies like “yes” apply what-if scenarios — and every change updates the plan, 3D model and simulation.
              </p>
              <div className="ai-start-grid">
                {STARTERS.map((s) => (
                  <button key={s} className="ai-start-card" onClick={() => ask(s)} disabled={aiBusy}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => {
            const isUser = m.role === 'user';
            return (
              <div key={m.id} className={`msg ${isUser ? 'msg-user' : 'msg-assistant'}`}>
                <span className="msg-avatar">
                  <Icon name={isUser ? 'pointer' : 'bot'} size={14} />
                </span>
                <div className="msg-body">
                  <div className="msg-bubble">{m.text}</div>

                  {!isUser && (m.intent || m.applied) && (
                    <div className="msg-meta">
                      {m.intent && <span className="badge badge-info">{titleCase(m.intent)}</span>}
                      {m.applied && (
                        <span className="badge badge-ok">
                          <Icon name="check" size={11} /> Applied to model
                        </span>
                      )}
                    </div>
                  )}

                  {!isUser && m.understood && m.understood.length > 0 && (
                    <div className="understood-chips">
                      {m.understood.map((u, i) => (
                        <span key={`${u.label}-${i}`} className="understood-chip">
                          {u.label}: <b>{u.value}</b>
                        </span>
                      ))}
                    </div>
                  )}

                  {!isUser && m.suggestions && m.suggestions.length > 0 && m.id === lastAssistantId && !aiBusy && (
                    <div className="suggestions">
                      {m.suggestions.map((s, i) => (
                        <button key={`${s}-${i}`} className="suggestion-chip" onClick={() => ask(s)}>
                          {s}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="msg-time">{m.time}</div>
                </div>
              </div>
            );
          })}

          {aiBusy && (
            <div className="msg msg-assistant">
              <span className="msg-avatar">
                <Icon name="bot" size={14} />
              </span>
              <div className="msg-body">
                <div className="typing">
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                  <span style={{ marginLeft: 6 }}>ArchAI is reasoning locally…</span>
                </div>
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>
      </div>

      <div className="chat-compose">
        <div className="chat-compose-inner">
          <div className="chat-input-row">
            <textarea
              ref={inputRef}
              className="chat-input"
              rows={1}
              placeholder="Ask anything: edit the design, place assets, calculate, or try a what-if…"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                const el = e.target;
                el.style.height = 'auto';
                el.style.height = `${Math.min(120, el.scrollHeight)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              disabled={aiBusy}
            />
            <button className="chat-send" onClick={submit} disabled={aiBusy || text.trim().length === 0} title="Send (Enter)">
              <Icon name={aiBusy ? 'loader' : 'send'} size={16} className={aiBusy ? 'spin' : ''} />
            </button>
          </div>
          <div className="chat-hint">
            <span>
              <span className="kbd">Enter</span> send · <span className="kbd">Shift</span>+<span className="kbd">Enter</span> new line
            </span>
            <span>Runs locally · your designs never leave this machine</span>
          </div>
        </div>
      </div>
    </div>
  );
}
