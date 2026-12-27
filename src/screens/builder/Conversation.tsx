// The conversation with the assistant: the main part of the builder. The assistant's questions are answered here,
// changes are asked for here, and a failed Check shows as a card with its fixes under the message about it.
import { useMemo, useRef, useState } from 'react';
import { TEMPLATE_LABELS } from '../../fixtures';
import { LOGO_ASSET_ID, draftModeIdOf, useStore } from '../../state';
import { ASSISTANT_NAME, Button, ChatMessages, Composer, Icon, navigate, type ChatLine } from '../../ui/kit';
import { progressText } from '../start/logic';
import { FixCard } from './Checks';
import { FAIL_SUFFIX, cameraOfCheck, exampleRequests, failMessageIndex } from './logic';

export function Conversation({ pending, onFix, onShowCamera }: { pending: boolean; onFix: (id: string) => void; onShowCamera: (cameraId: string) => void }) {
  const design = useStore((s) => s.design);
  const modeId = useStore(draftModeIdOf);
  const checks = useStore((s) => s.checks);
  const chat = useStore((s) => s.chat);
  const phase = useStore((s) => s.phase);
  const busy = useStore((s) => s.busy);
  const lastError = useStore((s) => s.lastError);
  const answers = useStore((s) => s.answers);
  const pendingQuestions = useStore((s) => s.pendingQuestions);
  const sendChat = useStore((s) => s.sendChat);
  const answer = useStore((s) => s.answer);
  const start = useStore((s) => s.start);
  const [draft, setDraft] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const asking = phase === 'asking';
  const examples = useMemo(() => exampleRequests(design, modeId), [design, modeId]);

  const lines = useMemo<ChatLine[]>(() => {
    const who = (from: string) => (from === 'designer' ? 'You' : ASSISTANT_NAME);
    // The store's line about a failed Check points at the Checks list. Here the fix sits under the message instead.
    const plain = (text: string) => (text.endsWith(FAIL_SUFFIX) ? text.slice(0, -FAIL_SUFFIX.length) : text);
    const out: ChatLine[] = chat.map((m) => ({ id: m.id, who: who(m.from), text: m.from === 'designer' ? m.text : plain(m.text), mine: m.from === 'designer' }));
    // Until the new draft is ready, the Checks still belong to the old Design, so they stay out of the conversation.
    if (pending) return out;
    const fails = checks.filter((c) => c.status === 'fail');
    const at = failMessageIndex(chat, fails);
    const card = (f: (typeof fails)[number]) => {
      const cam = cameraOfCheck(design, f);
      const label = design.cameras.find((c) => c.id === cam)?.label;
      return <FixCard key={f.message} result={f} onFix={onFix} cameraLabel={label} onShowCamera={cam ? () => onShowCamera(cam) : undefined} />;
    };
    if (chat.length === 0) {
      out.push({
        id: 'intro',
        who: ASSISTANT_NAME,
        text: `This is the ready ${TEMPLATE_LABELS[design.template].toLowerCase()} Design. Tell me what to change, in your own words.`,
      });
    }
    for (const f of fails) {
      const i = at.get(f.message);
      if (i !== undefined) {
        const line = out[i];
        out[i] = { ...line, text: `${line.text} Pick a fix:`, extra: card(f) };
      } else {
        out.push({ id: `fail-${f.message}`, who: ASSISTANT_NAME, text: `${f.message} Pick a fix:`, extra: card(f) });
      }
    }
    return out;
  }, [chat, checks, design, pending, onFix, onShowCamera]);

  const failedStart = pending && !busy && lastError !== null && phase === 'drafting';
  const send = () => {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft('');
    void (asking ? answer(text) : sendChat(text));
  };
  const retry = () => {
    const s = useStore.getState();
    void start(s.template, s.assets[LOGO_ASSET_ID] ?? null, s.description);
  };

  return (
    <section className="bt-talk" aria-label="Conversation with the assistant">
      <div className="bt-talk-head">
        <span className="bt-avatar" aria-hidden="true">
          <Icon name="chat" />
        </span>
        <h2>{ASSISTANT_NAME}</h2>
        {pending && !busy && (
          <button type="button" className="bt-link bt-talk-back" onClick={() => navigate('start')}>
            Change my description
          </button>
        )}
      </div>
      <ChatMessages lines={lines} className="bt-msgs" />
      <div className="bt-talk-foot">
        {busy && (
          <div className="bld-typing" aria-live="polite">
            <span className="bld-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            {phase === 'drafting' ? progressText(phase, answers.length) : 'The assistant is typing'}
          </div>
        )}
        {failedStart && (
          <div className="bt-retry">
            <span>The assistant could not answer just now.</span>
            <Button primary onClick={retry}>
              Try again
            </Button>
          </div>
        )}
        {asking && !busy && pendingQuestions.length > 0 && (
          <div className="bt-qcount">
            {`Question ${answers.length + 1} of ${answers.length + pendingQuestions.length}`}
          </div>
        )}
        {!pending && !busy && examples.length > 0 && (
          <div className="bt-chips" role="group" aria-label="Example requests">
            <span>Try</span>
            {examples.map((e) => (
              <button
                key={e}
                type="button"
                className="bt-chip"
                onClick={() => {
                  setDraft(e);
                  box.current?.focus();
                }}
              >
                {e}
              </button>
            ))}
          </div>
        )}
        {!failedStart && (
          <Composer
            key={asking ? 'answer' : 'change'}
            className="bt-compose"
            inputRef={box}
            value={draft}
            onChange={setDraft}
            onSend={send}
            disabled={busy || (pending && !asking)}
            rows={3}
            placeholder={asking ? 'Type your answer' : 'Describe a change'}
            label={asking ? (pendingQuestions[0] ?? 'Type your answer') : 'Describe a change'}
            tools={<span className="bt-compose-hint">Enter to send, Shift+Enter for a new line</span>}
          />
        )}
      </div>
    </section>
  );
}
