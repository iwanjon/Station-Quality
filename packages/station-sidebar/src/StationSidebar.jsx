import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons.jsx";
import { menu as defaultMenu } from "./menu.js";
import "./station-sidebar.css";

// The sidebar of every BMKG monitoring app. Each app renders it with its own
// name and the other apps' addresses; the menu (menu.js) and the look
// (station-sidebar.css) are the same everywhere.
//
// It uses no router: the app says which item is active (isActive) and may
// open its own pages itself (onNavigate, call event.preventDefault()).

// Ctrl/Cmd/Shift/middle click: let the browser open a new tab or window.
const isPlainClick = (event) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

// An item without "app" is a page of Station Quality, the main app.
const DEFAULT_APP = "station-quality";
const withApp = (item) =>
  item.children
    ? { ...item, children: item.children.map(withApp) }
    : { ...item, app: item.app || DEFAULT_APP };

// Warn once per missing address, so the console is not flooded on re-renders.
const warned = new Set();

export default function StationSidebar({
  app,
  appUrls = {},
  open,
  onOpenChange,
  isActive = () => false,
  onNavigate,
  items: rawItems = defaultMenu,
  footerItems = [],
  brand,
  className = "",
  style,
}) {
  const sidebarRef = useRef(null);

  // Every item of the menu is shown. One whose app has no address here is
  // shown greyed out, with a hint, instead of being hidden.
  const items = rawItems.map(withApp);

  // Where an item leads, or null when its app's address is not set.
  const hrefFor = (item) => {
    if (item.app === app) return item.path || "/";
    const base = (appUrls[item.app] || "").replace(/\/+$/, "");
    return base ? `${base}${item.path || "/"}` : null;
  };
  const missingAddress = (item) =>
    `No address for app "${item.app}" in ${app}: set it in this app's .env ` +
    `(APP_URLS in its sidebar file), or fix "app" in menu.js.`;

  useEffect(() => {
    for (const item of items.flatMap((entry) => entry.children || [entry])) {
      const key = `${app}:${item.app}`;
      if (hrefFor(item) === null && !warned.has(key)) {
        warned.add(key);
        console.warn(`[station-sidebar] "${item.label}": ${missingAddress(item)}`);
      }
    }
  });

  // Submenus start unfolded when they hold the active page.
  const [unfolded, setUnfolded] = useState(() =>
    items.filter((item) => item.children?.some(isActive)).map((item) => item.label)
  );
  const toggleGroup = (label) =>
    setUnfolded((list) =>
      list.includes(label) ? list.filter((other) => other !== label) : [...list, label]
    );

  // Clicking outside the open sidebar, or Escape, closes it.
  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event) => {
      if (sidebarRef.current && !sidebarRef.current.contains(event.target)) {
        onOpenChange(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    // A click inside an iframe (the embedded waveform viewer) never reaches
    // this document; the page only loses focus to the iframe. Treat that as a
    // click outside. activeElement is checked after the blur has finished.
    let blurTimer;
    const handleWindowBlur = () => {
      blurTimer = setTimeout(() => {
        if (document.activeElement?.tagName === "IFRAME") onOpenChange(false);
      }, 0);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("blur", handleWindowBlur);
    return () => {
      clearTimeout(blurTimer);
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, [open, onOpenChange]);

  const tooltip = (label) => !open && <span className="ss-tooltip">{label}</span>;

  const renderLink = (item, sub = false) => {
    const active = isActive(item);
    const href = hrefFor(item);

    if (href === null) {
      return (
        <span
          key={item.label}
          className={`${sub ? "ss-subitem" : "ss-item"} is-disabled`}
          aria-disabled="true"
          title={missingAddress(item)}
        >
          {!sub && <Icon name={item.icon} className="ss-icon" />}
          <span className="ss-label">{item.label}</span>
          {!sub && tooltip(item.label)}
        </span>
      );
    }

    return (
      <a
        key={item.label}
        href={href}
        className={`${sub ? "ss-subitem" : "ss-item"} ${active ? "is-active" : ""}`}
        aria-current={active ? "page" : undefined}
        target={item.newTab ? "_blank" : undefined}
        rel={item.newTab ? "noopener noreferrer" : undefined}
        onClick={(event) => {
          if (onNavigate && isPlainClick(event)) onNavigate(item, event);
        }}
      >
        {!sub && <Icon name={item.icon} className="ss-icon" />}
        <span className="ss-label">{item.label}</span>
        {!sub && tooltip(item.label)}
      </a>
    );
  };

  const renderGroup = (item) => {
    const expanded = open && unfolded.includes(item.label);
    const current = item.children.some(isActive);
    const id = `ss-sub-${item.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

    return (
      <div key={item.label}>
        <button
          type="button"
          className={`ss-item ${current || expanded ? "is-current" : ""}`}
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => {
            if (!open) {
              onOpenChange(true);
              if (!unfolded.includes(item.label)) toggleGroup(item.label);
              return;
            }
            toggleGroup(item.label);
          }}
        >
          <Icon name={item.icon} className="ss-icon" />
          <span className="ss-label">{item.label}</span>
          {open && (
            <Icon name={expanded ? "chevronDown" : "chevronRight"} size={16} className="ss-chevron" />
          )}
          {tooltip(item.label)}
        </button>

        {expanded && (
          <div id={id} className="ss-subnav">
            {item.children.map((child) => renderLink(child, true))}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      ref={sidebarRef}
      className={`ss-sidebar ${open ? "is-open" : ""} ${className}`}
      style={style}
    >
      <div className="ss-brand">
        {open &&
          (brand ?? (
            <div className="ss-brand-default">
              <span className="ss-brand-mark" aria-hidden="true">
                <Icon name="waveform" size={22} />
              </span>
              <span className="ss-brand-text">
                <strong>Monitoring Station</strong>
                <span>BMKG</span>
              </span>
            </div>
          ))}
        <button
          type="button"
          className="ss-toggle"
          onClick={() => onOpenChange(!open)}
          aria-label={open ? "Close menu" : "Open menu"}
        >
          <Icon name="menu" />
        </button>
      </div>

      <nav className="ss-nav" aria-label="Main navigation">
        {items.map((item) => (item.children ? renderGroup(item) : renderLink(item)))}
      </nav>

      {footerItems.length > 0 && (
        <div className="ss-footer">
          {footerItems.map((item) => (
            <button
              key={item.label}
              type="button"
              className={`ss-item ${item.tone === "danger" ? "is-danger" : ""}`}
              onClick={item.onClick}
            >
              <Icon name={item.icon} className="ss-icon" />
              <span className="ss-label">{item.label}</span>
              {tooltip(item.label)}
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}
