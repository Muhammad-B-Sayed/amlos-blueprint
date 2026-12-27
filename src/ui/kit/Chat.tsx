import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Icon } from './Icon';

/** One chat bubble. extra is drawn inside the bubble under the text, such as a card with fix buttons. */
export type ChatLine = { id: string; who: string; text: string; mine?: boolean; extra?: ReactNode };

/** Scrolling list of chat bubbles. Sticks to the newest message. empty shows when there are no lines. */
export function ChatMessages({ lines, empty, className }: { lines: ChatLine[]; empty?: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [lines.length]);
  return (
    <div className={className ? `msgs ${className}` : 'msgs'} ref={ref} role="log" aria-live="polite" aria-label="Conversation" tabIndex={0}>
      {lines.length === 0 && empty}
      {lines.map((l) => (
        <div key={l.id} className={l.mine ? 'm me' : 'm'}>
          <span className="who">{l.who}</span>
          {l.text}
          {l.extra}
        </div>
      ))}
    </div>
  );
}

/** Text box with a send button. Clears itself after sending. */
export function Compose({ placeholder, onSend, disabled, label }: { placeholder: string; onSend: (text: string) => void; disabled?: boolean; label?: string }) {
  const [text, setText] = useState('');
  return (
    <form
      className="compose"
      onSubmit={(e) => {
        e.preventDefault();
        const v = text.trim();
        if (!v || disabled) return;
        onSend(v);
        setText('');
      }}
    >
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={label ?? placeholder} autoComplete="off" />
      <button type="submit" aria-label="Send" disabled={disabled}>
        <Icon name="send" small />
      </button>
    </form>
  );
}

export type ComposerProps = {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  placeholder: string;
  label?: string;
  disabled?: boolean; // the send action is not available, typing still is
  rows?: number;
  tools?: ReactNode; // left of the send action, such as an attach button
  send?: ReactNode; // the send action; a round Send button when left out
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  className?: string;
};

/** A large multi-line message box, the main control of the design tool. Enter sends, Shift+Enter starts a new line. */
export function Composer({ value, onChange, onSend, placeholder, label, disabled, rows = 3, tools, send, inputRef, className }: ComposerProps) {
  return (
    <form
      className={className ? `composer ${className}` : 'composer'}
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled && value.trim()) onSend();
      }}
    >
      <textarea
        ref={inputRef}
        value={value}
        rows={rows}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          if (!disabled && value.trim()) onSend();
        }}
        placeholder={placeholder}
        aria-label={label ?? placeholder}
      />
      <div className="composer-foot">
        <div className="composer-tools">{tools}</div>
        {send ?? (
          <button type="submit" className="composer-send" aria-label="Send" disabled={disabled || !value.trim()}>
            <Icon name="send" small />
          </button>
        )}
      </div>
    </form>
  );
}
