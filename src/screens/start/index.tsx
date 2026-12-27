// Start: the opening of a conversation. The Designer describes the room, picks a room type, and is taken
// to the builder, where the assistant's questions are asked in the same conversation.
import { useRef, useState, type ChangeEvent } from 'react';
import type { Template } from '../../contract';
import { TEMPLATE_LABELS } from '../../fixtures';
import { READY_LOGOS } from '../../fixtures/logos';
import { LOGO_ASSET_ID, useStore } from '../../state';
import { APP_NAME, ASSISTANT_NAME, AppWindow, CallToAction, Composer, Icon, navigate } from '../../ui/kit';
import { EXAMPLE_DESCRIPTIONS, LOGO_TYPES, TEMPLATE_BLURBS, TEMPLATE_ORDER, designItHint, logoProblem, logoToUse } from './logic';
import { TemplatePicture } from './TemplatePicture';
import './start.css';

type LogoChoice = { kind: 'none' } | { kind: 'skipped' } | { kind: 'file'; name: string; dataUrl: string };

export default function StartScreen() {
  const busy = useStore((s) => s.busy);
  const start = useStore((s) => s.start);

  // Pick up where the Designer left off if they come back to this screen.
  const [template, setTemplate] = useState<Template | null>(() => (useStore.getState().phase === 'idle' ? null : useStore.getState().template));
  const [description, setDescription] = useState(() => useStore.getState().description);
  const [logo, setLogo] = useState<LogoChoice>(() => {
    // A sample logo from an earlier visit is not the Designer's own: let it follow the template instead.
    const saved = useStore.getState().assets[LOGO_ASSET_ID];
    const own = saved && !Object.values(READY_LOGOS).includes(saved);
    return own && useStore.getState().phase !== 'idle' ? { kind: 'file', name: 'Your logo', dataUrl: saved } : { kind: 'none' };
  });
  const [logoError, setLogoError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const textBox = useRef<HTMLTextAreaElement>(null);

  const canDesign = template !== null && description.trim().length > 0 && !busy;
  const sample = template && logo.kind === 'none' ? READY_LOGOS[template] : null;
  const shownLogo = logoToUse(logo, sample);

  function designIt() {
    // The saved replies are keyed by template, so a room type must be picked before the assistant can answer.
    if (!template || !description.trim() || busy) return;
    void start(template, shownLogo, description.trim());
    navigate('builder');
  }

  // One click on a room type picks it and, unless the Designer has written their own words, fills in its example to edit.
  function pickType(t: Template) {
    setTemplate(t);
    setDescription((text) => (text.trim() === '' || Object.values(EXAMPLE_DESCRIPTIONS).includes(text) ? EXAMPLE_DESCRIPTIONS[t] : text));
  }

  function onLogoFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = logoProblem(file);
    if (problem) {
      setLogoError(problem);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setLogoError(null);
      setLogo({ kind: 'file', name: file.name, dataUrl: String(reader.result) });
    };
    reader.onerror = () => setLogoError('That file could not be read. Try another one.');
    reader.readAsDataURL(file);
  }

  const logoName = logo.kind === 'file' ? logo.name : sample ? 'Sample logo' : logo.kind === 'skipped' ? 'No logo' : 'Add a logo';
  // Removing a file, or undoing a skip, goes back to the sample. Declining the sample means no logo.
  const logoUndo = logo.kind === 'file' ? 'Remove' : logo.kind === 'skipped' ? 'Use the sample' : sample ? 'Use no logo' : null;

  const attach = (
    <div className="st-attach">
      <input ref={fileInput} type="file" accept={LOGO_TYPES.join(',')} onChange={onLogoFile} hidden aria-label="Logo file" />
      <button
        type="button"
        className="st-attach-btn"
        onClick={() => fileInput.current?.click()}
        aria-label={logo.kind === 'file' ? `Logo: ${logo.name}. Choose another file` : sample ? 'Logo: sample logo. Choose your own file' : 'Add a logo, PNG, SVG or JPEG up to 300 KB'}
        title="PNG, SVG or JPEG, up to 300 KB. It shows once, in a corner of the trainees' screen."
      >
        <span className="st-attach-pic">{shownLogo ? <img src={shownLogo} alt="" /> : <Icon name="image" small />}</span>
        <span className="st-attach-name">{logoName}</span>
      </button>
      {logoUndo && (
        <button
          type="button"
          className="st-attach-undo"
          onClick={() => {
            setLogo(logo.kind === 'none' ? { kind: 'skipped' } : { kind: 'none' });
            setLogoError(null);
          }}
        >
          {logoUndo}
        </button>
      )}
    </div>
  );

  return (
    <AppWindow title={APP_NAME} subtitle="Hackathon prototype">
      <div className="st">
        <div className="st-col">
          <div className="st-hello">
            <span className="st-avatar" aria-hidden="true">
              <Icon name="chat" />
            </span>
            <div>
              <span className="st-who">{ASSISTANT_NAME}</span>
              <h2 className="st-ask">What room are you setting up?</h2>
            </div>
          </div>

          <Composer
            className="st-compose"
            inputRef={textBox}
            value={description}
            onChange={setDescription}
            onSend={designIt}
            disabled={!canDesign}
            rows={7}
            placeholder="Describe the room, who will use it and what remote viewers need to see."
            label="Describe the room and the session"
            tools={attach}
            send={
              <span className="st-send">
                <span className="st-send-hint" id="st-hint">
                  {designItHint({ busy, template: template !== null, text: description.trim().length > 0 })}
                </span>
                <CallToAction onClick={designIt} disabled={!canDesign} describedBy="st-hint">
                  {busy ? 'Working…' : 'Design it'}
                </CallToAction>
              </span>
            }
          />
          {logoError && (
            <p className="st-error" role="alert">
              {logoError}
            </p>
          )}

          <section className="st-types" aria-labelledby="st-types-h">
            <h3 id="st-types-h">Room type</h3>
            <div className="st-cards" role="radiogroup" aria-labelledby="st-types-h">
              {TEMPLATE_ORDER.map((t) => (
                <div key={t} className={template === t ? 'st-card on' : 'st-card'}>
                  <button
                    type="button"
                    className="st-pick"
                    role="radio"
                    aria-checked={template === t}
                    tabIndex={template === t || (template === null && t === TEMPLATE_ORDER[0]) ? 0 : -1}
                    onClick={() => pickType(t)}
                    onKeyDown={(e) => {
                      // Arrow keys move the choice along the row, as in any group of radio buttons.
                      const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
                      if (!step) return;
                      e.preventDefault();
                      const next = TEMPLATE_ORDER[(TEMPLATE_ORDER.indexOf(t) + step + TEMPLATE_ORDER.length) % TEMPLATE_ORDER.length];
                      pickType(next);
                      e.currentTarget.closest('[role="radiogroup"]')?.querySelectorAll<HTMLElement>('[role="radio"]')[TEMPLATE_ORDER.indexOf(next)]?.focus();
                    }}
                  >
                    <TemplatePicture template={t} />
                    <span className="st-pick-text">
                      <b>
                        {TEMPLATE_LABELS[t]}
                        {template === t && <Icon name="check" small />}
                      </b>
                      <span>{TEMPLATE_BLURBS[t]}</span>
                    </span>
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </AppWindow>
  );
}
