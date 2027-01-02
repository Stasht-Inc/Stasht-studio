// The live widget's stylesheet (public/widget-embed.html's <style>, copied verbatim: tests/widget/frontDeskLook.test.mjs
// checks the two match). Studio's previews draw the widget with the same class names inside a .fdw wrapper, and
// frontDeskLook.ts scopes every rule to it (scopeWidgetCss). Do not edit here: change widget-embed.html, then copy.
export const WIDGET_EMBED_CSS = `
      /* Chris's Front Desk design (9 Dec 2026; the Floor Company demo is one saved configuration of it). One brand colour
         drives every coloured surface: widget-embed.js sets --brand, --brand-ink and the tints from it (brandTokens in
         widget-core.js); the color-mix() fallbacks cover a cached older widget-core.js. Everything else is fixed. */
      :root {
        /* --brand-text: the brand as text / icons / borders on white, darkened when too pale to read (brandText). */
        --brand: #6C60FF; --brand-ink: #ffffff; --brand-text: var(--brand);
        --tint-8: color-mix(in srgb, var(--brand) 8%, #fff); --tint-12: color-mix(in srgb, var(--brand) 12%, #fff);
        --tint-13: color-mix(in srgb, var(--brand) 13%, #fff); --tint-22: color-mix(in srgb, var(--brand) 22%, #fff);
        --tint-24: color-mix(in srgb, var(--brand) 24%, #fff); --ring: color-mix(in srgb, var(--brand-text) 14%, transparent);
        --head-sub: color-mix(in srgb, var(--brand-ink) 88%, var(--brand));
        --ink: #14110E; --quiet: #5C554D; --quiet-2: #6B635B; --faint: #8A8178; --thread: #F8FAF9; --field: #DCE4E0;
        --hair: #E2EAE6; --hair-2: #E7EDEA; --presence: #3F9A6B; --presence-off: #DC2626; --error: #B3261E; --stasht: #6C60FF;
        --display: Archivo, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
        --panel-w: 396px; --panel-max-h: 766px; --thread-tall: 616px;
      }
      * { box-sizing: border-box; }
      [hidden] { display: none !important; }
      html, body { margin: 0; background: transparent; }
      body { font: 14px/1.5 "Source Sans 3", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--ink); -webkit-font-smoothing: antialiased; }
      /* Padding is set by widget-embed.js (widgetLayout in widget-core.js): the gap to the viewport's edges with a
         loader since 9 Dec 2026, else room for the shadows. This is the no-JS fallback. */
      #root { display: inline-block; width: max-content; padding: 13px 18px 26px; }
      button, input, select, textarea { font: inherit; color: inherit; }
      button { cursor: pointer; }
      a:focus-visible, button:focus-visible { outline: 2px solid var(--brand-text); outline-offset: 2px; }
      .sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
      svg { display: block; flex: none; }

      /* ---- Closed: the callout card above a square launcher ---- */
      /* min-width: room for the launcher's "Ask Front Desk" pill inside the frame (the loader's clip shows it only on hover). */
      .closed { display: flex; flex-direction: column; align-items: flex-end; gap: 15px; min-width: 216px; }
      .closed.left { align-items: flex-start; }
      .launcher { position: relative; display: flex; align-items: center; justify-content: center; gap: 0; height: 64px; min-width: 64px;
        padding: 0 18px; border: 0; border-radius: 20px; background: var(--brand); color: var(--brand-ink);
        box-shadow: 0 13px 29px -8px rgba(20, 17, 14, .45); transition: gap .22s ease; }
      .launcher > svg { width: 28px; height: 28px; }
      .launch-label { max-width: 0; overflow: hidden; white-space: nowrap; font: 600 15px/1 var(--display);
        transition: max-width .28s cubic-bezier(.2, .8, .3, 1); }
      .launcher:hover, .launcher:focus-visible, .callout:hover ~ .launcher, .callout:focus-within ~ .launcher { gap: 10px; }
      .launcher:hover .launch-label, .launcher:focus-visible .launch-label,
      .callout:hover ~ .launcher .launch-label, .callout:focus-within ~ .launcher .launch-label { max-width: 198px; }
      .launcher .unread { position: absolute; top: -4px; right: -4px; width: 16px; height: 16px; border-radius: 50%; background: #ef4444; border: 3px solid #fff; }
      .closed.left .launcher .unread { right: auto; left: -4px; }

      /* ---- Closed: the Tab and the Side bookmark (Chris's "Front-end launcher", 11 Dec 2026) ---- */
      /* The Tab sits on the page's bottom edge, 16 px in from the corner (widgetLayout pads #root); the Side bookmark on
         the side edge, halfway down (the loader: frameBottom). Square where they meet the page's edge, rounded inside. */
      .closed.tab, .closed.bookmark { min-width: 0; }
      .closed.bookmark .callout { margin-inline: 16px; }
      .tab-launcher, .mark-launcher { position: relative; display: flex; align-items: center; height: 56px; border: 0; background: var(--brand);
        color: var(--brand-ink); white-space: nowrap; box-shadow: 0 12px 26px -8px rgba(20, 17, 14, .45); }
      .tab-launcher { gap: 10px; padding: 0 20px; border-radius: 16px 16px 0 0; font: 500 16px/1 "Source Sans 3", system-ui, sans-serif; }
      .tab-launcher > svg { width: 20px; height: 20px; }
      .mark-launcher { justify-content: center; gap: 10px; min-width: 160px; padding: 0 16px; border-radius: 16px 0 0 16px;
        font: 600 14px/1 "Source Sans 3", system-ui, sans-serif; }
      .closed.left .mark-launcher { border-radius: 0 16px 16px 0; }
      .mark-icon { display: flex; align-items: center; justify-content: center; flex: none; width: 36px; height: 36px; border-radius: 50%;
        background: rgba(255, 255, 255, .15); }
      .mark-icon svg { width: 20px; height: 20px; }
      .tab-launcher:hover, .mark-launcher:hover { filter: brightness(1.06); }
      /* The outline stays inside: outside it would be cut by the page's edge. */
      .tab-launcher:focus-visible, .mark-launcher:focus-visible { outline: 2px solid var(--brand-ink); outline-offset: -6px; }
      .tab-launcher .unread, .mark-launcher .unread { position: absolute; top: -4px; width: 15px; height: 15px; border-radius: 50%; background: #ef4444;
        border: 2.5px solid #fff; }
      .tab-launcher .unread { right: -4px; }
      .closed.left .tab-launcher .unread, .mark-launcher .unread { right: auto; left: -4px; }
      .closed.left .mark-launcher .unread { left: auto; right: -4px; }

      .callout { position: relative; width: min(350px, var(--panel-w)); padding: 20px 22px 22px; background: #fff; border-radius: 20px;
        box-shadow: 0 20px 48px -14px rgba(20, 17, 14, .36), 0 2px 9px -4px rgba(20, 17, 14, .12); transition: transform .2s ease; }
      .callout:hover { transform: translateY(-2px); }
      .callout.pop { animation: callout-in .34s cubic-bezier(.2, .8, .3, 1.1) backwards; transform-origin: bottom right; }
      .closed.left .callout.pop { transform-origin: bottom left; }
      @keyframes callout-in { from { opacity: 0; transform: translateY(11px) scale(.97); } to { opacity: 1; transform: none; } }
      .callout::after { content: ''; position: absolute; right: 29px; bottom: -7px; width: 18px; height: 18px; background: #fff;
        border-radius: 3px; transform: rotate(45deg); }
      .closed.left .callout::after { right: auto; left: 29px; }
      /* The whole card opens the chat: a transparent button over it, with the × and any answers above it. */
      .callout-hit { position: absolute; inset: 0; z-index: 2; width: 100%; height: 100%; padding: 0; border: 0; border-radius: 20px; background: transparent; }
      .callout-hit:focus-visible { outline: 2px solid var(--brand-text); outline-offset: 2px; }
      .ctop { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
      .count { display: flex; align-items: center; gap: 7px; margin-right: auto; color: var(--brand-text); font-size: 14px; font-weight: 600; white-space: nowrap; }
      .closed.left .count { margin-right: auto; }
      .count .cdot { display: none; } /* the presence dot is on the avatar (Chris 15 Dec 2026) */
      .dismiss { position: relative; z-index: 3; display: flex; align-items: center; justify-content: center; flex: none; width: 29px; height: 29px;
        margin-left: auto; padding: 0; border: 0; border-radius: 8px; background: transparent; color: var(--faint); }
      .dismiss:hover { background: #F1F4F2; color: #4A433C; }
      .dismiss svg { width: 15px; height: 15px; }
      .ctitle { font: 700 14pt/1.2 var(--display); letter-spacing: -.02em; color: var(--ink); overflow-wrap: anywhere; }
      .ctitle.clamp { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
      .csub { margin-top: 4px; font-size: 16px; line-height: 1.45; color: var(--quiet); }

      /* ---- The avatar stack: business mark, online people, the AI last; each over the next, ringed in what's behind ---- */
      .stack { display: flex; align-items: center; flex: none; }
      .left .stack { direction: rtl; } /* docked left: the order mirrors */
      .disc { position: relative; display: flex; align-items: center; justify-content: center; flex: none; width: 32px; height: 32px;
        margin-inline-start: -5px; border-radius: 50%; box-shadow: 0 0 0 2px var(--ring-bg, #fff); background: var(--tint-12); }
      .disc:first-child { margin-inline-start: 0; }
      .disc img, .disc .ini { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; border-radius: inherit;
        object-fit: cover; font-size: 12px; font-weight: 600; }
      .disc.mark { width: 35px; height: 35px; border-radius: 9px; background: var(--tint-8); color: var(--brand-text); overflow: hidden; }
      .disc.mark svg { width: 20px; height: 20px; }
      .disc.ai { background: var(--tint-8); color: var(--brand-text); }
      .disc.ai svg { width: 16px; height: 16px; }
      /* The agent photo (Chris 15 Dec 2026): a thin grey ring so a photo with a white background still reads as a circle
         on the white callout, its presence dot on it. The square account logo and the first circle sit apart, not tucked. */
      .disc.ai.has-img { box-sizing: border-box; background: #fff; border: 1px solid rgba(17, 24, 39, 0.16); }
      .disc.mark + .disc { margin-inline-start: 6px; }
      .disc .dot { position: absolute; inset-inline-end: -1px; bottom: -1px; width: 10px; height: 10px; border-radius: 50%; background: var(--presence);
        box-shadow: 0 0 0 2px var(--ring-bg, #fff); }
      .disc .dot.off { background: var(--presence-off); } /* the AI can't answer right now (Chris 17 Dec 2026): red, not green */
      .head { --ring-bg: var(--brand); }
      .callout { --ring-bg: #fff; }
      .callout .disc { width: 33px; height: 33px; }
      .callout .disc.mark { width: 33px; height: 33px; background: var(--brand); color: var(--brand-ink); }
      .callout .disc.mark svg { width: 19px; height: 19px; }

      /* ---- Open panel ---- */
      .panel { position: relative; display: flex; flex-direction: column; width: var(--panel-w); max-height: var(--panel-max-h); overflow: hidden;
        background: #fff; border-radius: 18px; box-shadow: 0 22px 51px -12px rgba(20, 17, 14, .34), 0 3px 11px -4px rgba(20, 17, 14, .14); }
      .head { flex: none; display: flex; align-items: center; gap: 13px; padding: 15px 18px; background: var(--brand); color: var(--brand-ink); }
      .who { min-width: 0; margin-right: auto; }
      .who h2 { margin: 0; font: 700 15px/1.3 var(--display); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .who p { margin: 1px 0 0; font-size: 13px; line-height: 1.35; color: var(--head-sub); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .close { display: flex; align-items: center; justify-content: center; flex: none; width: 29px; height: 29px; padding: 0; border: 0; border-radius: 8px;
        background: rgba(255, 255, 255, .16); background: color-mix(in srgb, var(--brand-ink) 16%, transparent); color: var(--brand-ink); }
      .close:hover { background: rgba(255, 255, 255, .26); background: color-mix(in srgb, var(--brand-ink) 26%, transparent); }
      .close svg { width: 14px; height: 14px; }
      .head .close:focus-visible { outline-color: var(--brand-ink); }
      .scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }

      /* ---- Intake form ---- */
      .intake { display: flex; flex-direction: column; gap: 13px; padding: 18px; }
      .intro { display: flex; flex-direction: column; gap: 11px; }
      .prompt { display: flex; align-items: flex-start; gap: 11px; }
      .prompt .pdisc { display: flex; align-items: center; justify-content: center; flex: none; width: 31px; height: 31px; margin-top: 2px;
        border-radius: 50%; background: var(--tint-8); color: var(--brand-text); }
      .prompt .pdisc svg { width: 16px; height: 16px; }
      .prompt .pdisc.has-img { overflow: hidden; background: #fff; }
      .prompt .pdisc img { width: 100%; height: 100%; object-fit: cover; }
      .prompt p { margin: 0; padding: 11px 13px; border-radius: 11px; background: #F4F2EF; color: var(--ink); font-size: 14px; line-height: 1.5;
        white-space: pre-wrap; overflow-wrap: anywhere; }
      .prompt p a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
      .field { display: block; width: 100%; margin: 0; padding: 14px 15px; border: 1px solid var(--field); border-radius: 12px; outline: none;
        background: #fff; color: var(--ink); font-size: 15px; line-height: 1.35; }
      textarea.field { resize: none; min-height: 0; }
      .field::placeholder, .num::placeholder, .composer textarea::placeholder { color: var(--faint); opacity: 1; }
      .field:focus { border-color: var(--brand-text); box-shadow: 0 0 0 3px var(--ring); }
      /* Name is highlighted when the form opens, to prompt the visitor (Chris, 12 Dec 2026), until any field takes the focus or it has a value. */
      .intake:not(:focus-within) .field.cue:placeholder-shown:not(.is-err) { border-color: var(--brand-text); box-shadow: 0 0 0 3px var(--ring); }
      .field.is-err, .phonebox.is-err { border-color: var(--error); }
      .field.is-err:focus, .phonebox.is-err:focus-within { border-color: var(--error); box-shadow: 0 0 0 3px rgba(179, 38, 30, .15); }
      .err { margin: -4px 0 0; color: var(--error); font-size: 14px; font-weight: 500; line-height: 1.35; }
      /* Mobile number: the country code and the number in one bordered box, the focus ring round both. */
      .phonebox { display: flex; align-items: stretch; overflow: hidden; border: 1px solid var(--field); border-radius: 12px; background: #fff; }
      .phonebox:focus-within { border-color: var(--brand-text); box-shadow: 0 0 0 3px var(--ring); }
      .cc { flex: none; margin: 0; padding: 0 33px 0 14px; border: 0; border-right: 1px solid #E6ECE9; border-radius: 0; outline: none;
        background: #F6F8F7 url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%234A433C' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E") no-repeat right 12px center;
        color: var(--ink); font-size: 15px; font-weight: 600; -webkit-appearance: none; appearance: none; cursor: pointer; }
      .cc:focus-visible { background-color: var(--tint-8); }
      .num { flex: 1 1 auto; min-width: 0; margin: 0; padding: 14px 15px; border: 0; outline: none; background: transparent; color: var(--ink); font-size: 15px; line-height: 1.35; }
      /* Phone / Email when the widget shows both (two real radios as a segmented control). */
      .contact { display: flex; flex-direction: column; gap: 11px; min-width: 0; margin: 0; padding: 0; border: 0; }
      .seg { display: flex; gap: 4px; padding: 4px; border-radius: 12px; background: #F1F4F2; }
      .seg label { flex: 1 1 0; display: block; min-width: 0; }
      .seg input { position: absolute; width: 0; height: 0; margin: 0; opacity: 0; }
      .seg span { display: flex; align-items: center; justify-content: center; gap: 7px; height: 40px; padding: 0 9px; border-radius: 9px;
        color: #4A433C; font-size: 14px; font-weight: 600; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .seg span svg { width: 15px; height: 15px; }
      .seg input:checked + span { background: #fff; color: var(--brand-text); box-shadow: 0 1px 3px rgba(20, 17, 14, .16); }
      .seg input:focus-visible + span { box-shadow: 0 0 0 3px var(--ring), 0 1px 3px rgba(20, 17, 14, .16); }
      .legal { margin: 0; color: var(--quiet-2); font-size: 13px; line-height: 1.45; }
      .actions { display: flex; align-items: center; gap: 11px; }
      .attach { display: flex; align-items: center; justify-content: center; flex: none; width: 51px; height: 51px; padding: 0;
        border: 1px solid var(--field); border-radius: 12px; background: #fff; color: #4A433C; }
      .attach:hover:not([disabled]) { border-color: var(--brand-text); color: var(--brand-text); }
      .attach svg { width: 19px; height: 19px; }
      .send { flex: 1 1 auto; height: 51px; padding: 0 18px; border: 0; border-radius: 12px; background: var(--brand); color: var(--brand-ink);
        font: 600 16px/1 var(--display); }
      .send[disabled], .attach[disabled] { opacity: .5; cursor: default; }

      /* ---- Conversation ---- */
      .thread { display: flex; flex-direction: column; gap: 12px; flex: 0 1 auto; min-height: 0; max-height: 350px; overflow-y: auto;
        padding: 16px 18px; background: var(--thread); overscroll-behavior: contain; transition: max-height .3s ease; }
      /* Once a reply carries product cards the thread grows to min(616px, viewport - 237px) (--thread-tall) for the session. */
      .thread.tall { max-height: var(--thread-tall); }
      .intake .thread-rows { display: flex; flex-direction: column; gap: 12px; }
      /* Ask first, opened from the launcher: the first question's answers under its bubble (past the 31px disc + 11px gap). */
      .intake .msg.first-q { padding-left: 42px; }
      .msg { display: flex; flex-direction: column; gap: 4px; max-width: 88%; align-self: flex-start; align-items: flex-start; }
      .msg.me { align-self: flex-end; align-items: flex-end; }
      .msg.wide { max-width: 100%; width: 100%; }
      /* AI replies with the agent's picture (12 Dec 2026): the 31px disc beside the bubble, as on the opening question. */
      .msg.bot.has-av { position: relative; padding-left: 42px; }
      .msg.bot.has-av .mav { position: absolute; left: 0; top: 2px; width: 31px; height: 31px; border-radius: 50%; overflow: hidden; background: #fff; }
      .msg.bot.has-av .mav img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .bubble { padding: 10px 13px; border: 1px solid var(--tint-24); border-radius: 13px 13px 13px 3px; background: #fff; color: var(--ink);
        font-size: 14px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
      .msg.me .bubble { border-color: transparent; border-radius: 13px 13px 3px 13px; background: var(--tint-13); }
      .bubble a { color: inherit; text-decoration: underline; text-underline-offset: 2px; font-weight: 500; }
      .bubble a:focus-visible { outline: 2px solid currentColor; outline-offset: 1px; border-radius: 2px; }
      .meta { display: flex; align-items: center; gap: 6px; padding: 0 3px; color: var(--faint); font-size: 11px; line-height: 1.3; }
      .meta .ai-tag { color: var(--brand-text); font-weight: 600; letter-spacing: .06em; }
      .meta .who-name { color: var(--quiet-2); font-weight: 600; }
      .msg.pending { opacity: .7; }
      /* The AI disclosure (spec part 2 §3) as Chris's brand-tint bar; joined / left lines quiet and centred. */
      .sys { margin: 0; padding: 10px 12px; border-radius: 9px; background: var(--tint-8); color: var(--quiet); font-size: 13px; line-height: 1.5; }
      .sys.joined { align-self: center; padding: 0 9px; background: transparent; color: var(--quiet-2); font-weight: 500; text-align: center; }
      .bubble.typing { display: inline-flex; align-items: center; gap: 6px; padding: 14px 15px; }
      .tdot { width: 7px; height: 7px; border-radius: 50%; background: var(--faint); animation: tdot 1.2s infinite ease-in-out; }
      .tdot:nth-child(2) { animation-delay: .15s; }
      .tdot:nth-child(3) { animation-delay: .3s; }
      @keyframes tdot { 0%, 60%, 100% { opacity: .35; transform: translateY(0); } 30% { opacity: 1; transform: translateY(-3px); } }

      /* Product cards: "From the stock list", then one row each (photo, name, SKU · spec, price), the whole row a link. */
      .cards { display: flex; flex-direction: column; gap: 8px; width: 100%; margin-top: 3px; }
      .cards-label { padding-left: 2px; color: #6B7F77; font-size: 11px; font-weight: 700; letter-spacing: .09em; text-transform: uppercase; }
      .pc, .camp { display: flex; align-items: center; gap: 11px; width: 100%; padding: 9px; border: 1px solid var(--hair); border-radius: 11px;
        background: #fff; color: var(--ink); text-decoration: none; }
      .pc:hover, .camp:hover { border-color: var(--brand-text); }
      .thumb { display: flex; align-items: center; justify-content: center; flex: none; width: 46px; height: 46px; overflow: hidden; border-radius: 8px;
        background: var(--tint-8); color: var(--brand-text); }
      .thumb svg { width: 22px; height: 22px; }
      .thumb img { display: block; width: 100%; height: 100%; object-fit: cover; }
      .pc-main { display: flex; flex-direction: column; min-width: 0; margin-right: auto; }
      .pc-name { font: 700 14px/1.3 var(--display); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
      .pc-spec { color: var(--quiet-2); font-size: 12px; line-height: 1.4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .pc-price { flex: none; font: 700 14px/1 var(--display); white-space: nowrap; }
      .camps { display: flex; flex-direction: column; gap: 8px; width: 100%; }
      .camp-cta { color: var(--brand-text); font-size: 13px; font-weight: 600; }
      .camp-go { display: flex; flex: none; color: var(--faint); }
      .camp-go svg { width: 18px; height: 18px; }

      /* Attachments */
      .atts { display: flex; flex-direction: column; gap: 7px; align-items: inherit; }
      .att-img { display: block; width: 220px; max-width: 100%; overflow: hidden; border: 1px solid var(--hair); border-radius: 11px; background: #fff; }
      .att-img img { display: block; width: 100%; max-height: 264px; object-fit: cover; }
      .att-file { display: flex; align-items: center; gap: 11px; max-width: 264px; padding: 9px 11px; border: 1px solid var(--hair); border-radius: 11px;
        background: #fff; color: var(--ink); font-size: 14px; font-weight: 500; text-decoration: none; }
      .att-file:hover { border-color: var(--brand-text); }
      .ficon { display: flex; align-items: center; justify-content: center; flex: none; width: 33px; height: 33px; border-radius: 8px; background: #FDECEA; color: var(--error); }
      .ficon svg { width: 18px; height: 18px; }
      .fname, .cname { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      /* Files waiting to go (the composer's, or the intake form's paperclip) */
      .queue { display: flex; flex-wrap: wrap; gap: 7px; }
      .composer .queue { margin-bottom: 10px; }
      .chip { position: relative; display: flex; align-items: center; gap: 9px; max-width: 100%; padding: 4px 33px 4px 4px; border: 1px solid var(--hair);
        border-radius: 11px; background: #fff; color: var(--ink); font-size: 13px; }
      .chip img, .chip .ficon { width: 33px; height: 33px; border-radius: 8px; object-fit: cover; }
      .chip .x { position: absolute; top: 50%; right: 4px; display: flex; align-items: center; justify-content: center; width: 24px; height: 24px;
        padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--faint); transform: translateY(-50%); }
      .chip .x:hover { background: #F1F4F2; color: var(--ink); }
      .chip .x svg { width: 13px; height: 13px; }

      /* Composer: a borderless box and the brand send button; Enter sends. */
      .composer { flex: none; padding: 12px 14px; border-top: 1px solid var(--hair-2); background: #fff; }
      .bar { display: flex; align-items: flex-end; gap: 10px; }
      .bar textarea { flex: 1 1 auto; min-width: 0; min-height: 35px; max-height: 141px; margin: 0; padding: 7px 0; border: 0; outline: none; resize: none;
        background: transparent; color: var(--ink); font-size: 14px; line-height: 1.5; overflow-y: auto; }
      .clip, .sendbtn { display: flex; align-items: center; justify-content: center; flex: none; width: 35px; height: 35px; padding: 0; border: 0; border-radius: 10px; }
      .clip { background: transparent; color: #4A433C; }
      .clip:hover:not([disabled]) { background: #F1F4F2; }
      .clip svg { width: 19px; height: 19px; }
      .sendbtn { background: var(--brand); color: var(--brand-ink); }
      .sendbtn svg { width: 16px; height: 16px; }
      /* Nothing to send yet: the brand tint with the arrow in the readable brand (a faded brand fill hid it on pale brands). */
      .sendbtn[disabled] { background: var(--tint-24); color: var(--brand-text); cursor: default; }
      .clip[disabled] { opacity: .45; cursor: default; }
      .composer .err { margin: 9px 2px 0; }
      .composer.ended { display: flex; flex-direction: column; gap: 10px; text-align: center; }
      .endedtext { margin: 0; color: var(--quiet); font-size: 14px; }
      .composer.ended .send { flex: none; height: 44px; font-size: 15px; }

      /* "Powered by Stasht" (Chris, 2026-10-02): Stasht purple whatever the brand colour. */
      .powered { flex: none; display: flex; align-items: center; justify-content: center; gap: 4px; padding: 8px 0 10px; background: #fff;
        color: #9A95AB; font-size: 12px; line-height: 1.2; text-decoration: none; }
      .powered svg { width: 15px; height: 10px; }
      .powered strong { color: var(--stasht); font-weight: 700; }
      .powered:hover span { color: var(--quiet); }

      /* ✕ with a conversation: "Would you like to end this chat?" (Chris, 10 Nov 2026) */
      .endask { position: absolute; inset: 0; z-index: 3; display: flex; align-items: flex-end; padding: 13px; background: rgba(20, 17, 14, .45); }
      .endcard { display: flex; flex-direction: column; gap: 11px; width: 100%; padding: 22px 20px 20px; border-radius: 15px; background: #fff; text-align: center;
        box-shadow: 0 20px 48px -14px rgba(20, 17, 14, .36); }
      .endcard h3 { margin: 0; color: var(--ink); font: 700 18px/1.3 var(--display); letter-spacing: -.01em; }
      .endcard p { margin: 0 0 7px; color: var(--quiet); font-size: 14px; line-height: 1.45; }
      .endcard .send { flex: none; width: 100%; }
      .keep { width: 100%; height: 51px; border: 1px solid var(--field); border-radius: 12px; background: #fff; color: var(--ink); font: 600 16px/1 var(--display); }
      .keep:hover { border-color: var(--brand-text); }

      /* ---- Front Desk context flows (Dec 2026): a question's answers under its bubble ---- */
      .flow { display: flex; flex-wrap: wrap; gap: 7px; min-width: 0; margin: 2px 0 0; padding: 0; border: 0; }
      .fchip { display: inline-flex; align-items: center; gap: 8px; min-height: 37px; padding: 7px 13px; border: 1px solid var(--brand-text); border-radius: 1099px;
        background: #fff; color: var(--brand-text); font-size: 14px; font-weight: 600; line-height: 1.3; text-align: left; }
      .fchip:hover:not([disabled]) { background: var(--tint-8); }
      .fchip[aria-pressed="true"] { background: var(--brand); color: var(--brand-ink); }
      .fchip[disabled] { cursor: default; }
      .fchip[disabled][aria-pressed="false"] { opacity: .45; }
      .fdot { flex: none; display: grid; place-content: center; width: 15px; height: 15px; border: 1.5px solid currentColor; border-radius: 50%; }
      .fchip[aria-pressed="true"] .fdot::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
      .fcheck { display: flex; flex-direction: column; gap: 9px; width: 290px; max-width: 100%; padding: 13px; border: 1px solid var(--hair); border-radius: 11px; background: #fff; }
      .fbox { display: flex; align-items: center; gap: 10px; color: var(--ink); font-size: 14px; cursor: pointer; }
      .fbox input { -webkit-appearance: none; appearance: none; display: grid; place-content: center; flex: none; width: 19px; height: 19px; margin: 0;
        border: 1.5px solid var(--field); border-radius: 6px; background: #fff; cursor: pointer; }
      .fbox input::before { content: ''; width: 10px; height: 6px; margin-top: -2px; border: solid var(--brand-ink); border-width: 0 0 2px 2px; transform: rotate(-45deg) scale(0); }
      .fbox input:checked { border-color: var(--brand-text); background: var(--brand); }
      .fbox input:checked::before { transform: rotate(-45deg) scale(1); }
      .fbox input:focus-visible { box-shadow: 0 0 0 3px var(--ring); }
      .fbox input[disabled] { cursor: default; }
      .fcheck.done .fbox { cursor: default; color: var(--quiet-2); }
      .fcheck.done .fbox input:checked + span { color: var(--ink); font-weight: 500; }
      /* A quote form on a Text input step (Chris, 2 Jan 2027): the checklist's card, the intake form's boxes, Send. */
      .fform { display: flex; flex-direction: column; gap: 12px; width: 290px; max-width: 100%; padding: 13px; border: 1px solid var(--hair); border-radius: 11px; background: #fff; box-sizing: border-box; }
      .fform .frow { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
      .fform .flabel { color: var(--ink); font-size: 14px; font-weight: 500; line-height: 1.3; overflow-wrap: anywhere; }
      .fform .req { color: var(--error); }
      .fform .field { width: 100%; min-width: 0; box-sizing: border-box; padding: 11px 13px; }
      .fform select.field { -webkit-appearance: none; appearance: none; padding-right: 34px; background: #fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%235C554D' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E") no-repeat right 13px center; }
      .fform .err { margin: 0; }
      .fform .fadd { width: auto; height: 42px; padding: 0 14px; align-self: flex-start; font-size: 14px; font-weight: 500; }
      .fform .fadd.is-err { border-color: var(--error); }
      .fform .queue { gap: 6px; }
      .fform .send { flex: none; align-self: stretch; height: 44px; font-size: 15px; }
      .fcontinue { flex: none; height: 42px; margin-top: 4px; font-size: 15px; }
      /* A page flow's pop-up (Chris, 7 Dec 2026): the callout card, its question as the headline, the answers below. */
      .callout .pchips { position: relative; z-index: 3; margin-top: 15px; }

      /* ---- Ask us… as a conversation (Chris, 12 Dec 2026) ---- */
      /* The in-thread choice (widget-core inThreadChoice): real radios drawn as pills inside the AI's message, above its
         tag. Chosen: filled with the brand colour, the other dimmed, both disabled. */
      .ichoice { display: flex; flex-wrap: wrap; gap: 8px; min-width: 0; margin: 4px 0 0; padding: 0; border: 0; }
      .ichoice label { display: block; }
      .ichoice input { position: absolute; width: 0; height: 0; margin: 0; opacity: 0; }
      .ichoice span { display: inline-flex; align-items: center; height: 34px; padding: 0 15px; border: 1px solid var(--tint-24); border-radius: 999px;
        background: #fff; color: var(--brand-text); font-size: 13.5px; font-weight: 600; white-space: nowrap; cursor: pointer; }
      .ichoice input:not(:disabled) + span:hover { border-color: var(--brand-text); }
      .ichoice input:focus-visible + span { box-shadow: 0 0 0 3px var(--ring); }
      .ichoice input:checked + span { background: var(--brand); border-color: var(--brand); color: var(--brand-ink); }
      .ichoice input:disabled + span { cursor: default; }
      .ichoice.done input:not(:checked) + span { opacity: .45; }
      /* The intake form inside the thread, between it and the composer: a hairline and the thread's background. The thread
         keeps room above it, so the exchange stays in view. */
      .askform { border-top: 1px solid var(--hair-2); background: var(--thread); }
      .thread.withform { min-height: 150px; }
      /* A card in the conversation chooses that product (a button); its page opens from the small View link beside it. */
      .pc.pick { padding: 0; gap: 0; }
      .pc.pick:hover { border-color: var(--hair); }
      .pc.pick:has(.pc-choose:hover:not([disabled])) { border-color: var(--brand-text); }
      .pc.pick:has(.pc-choose[aria-pressed="true"]) { border-color: var(--brand-text); box-shadow: inset 0 0 0 1px var(--brand-text); }
      .pc-choose { display: flex; align-items: center; gap: 11px; flex: 1 1 auto; min-width: 0; margin: 0; padding: 9px; border: 0; border-radius: 11px;
        background: transparent; color: inherit; text-align: left; }
      .pc-choose[disabled] { cursor: default; }
      .pc-view { display: flex; align-items: center; flex: none; align-self: stretch; padding: 0 13px; border-left: 1px solid var(--hair);
        color: var(--brand-text); font-size: 13px; font-weight: 600; text-decoration: none; }
      .pc-view:hover { text-decoration: underline; text-underline-offset: 2px; }
      .pc-view:focus-visible { outline-offset: -3px; border-radius: 0 11px 11px 0; }
      /* "Show more" under a reply's cards (Chris, 2 Jan 2027): the next 3, as a plain brand-coloured link. */
      .cards-more { align-self: flex-start; min-height: 36px; margin: 0; padding: 4px 2px; border: 0; background: transparent;
        color: var(--brand-text); font-size: 13px; font-weight: 600; }
      .cards-more:hover { text-decoration: underline; text-underline-offset: 2px; }

      /* ---- Phones (host page below 620 px, html.narrow): 16 px fields so iOS Safari never zooms ---- */
      .narrow .field, .narrow .num, .narrow .cc, .narrow .bar textarea { font-size: 18px; }

      /* A loader since 9 Dec 2026 draws these three shadows on the host page (?shade=1): the frame is clipped tight. */
      .host-shade .panel, .host-shade .callout, .host-shade .launcher { box-shadow: none; }
      .host-shade .tab-launcher, .host-shade .mark-launcher { box-shadow: none; }

      @media (prefers-reduced-motion: reduce) {
        .callout.pop { animation: none; }
        .callout, .launcher, .launch-label, .thread { transition: none; }
        .callout:hover { transform: none; }
        .tdot { animation: none; opacity: .6; }
      }
    `;
