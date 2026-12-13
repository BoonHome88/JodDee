import { useEffect, useState } from "react";
import { Download, LogOut, Moon, Share, ShieldCheck, SquarePlus, Sun } from "lucide-react";
import { usePrefs } from "../lib/prefs";

export type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function Settings(p: { installPrompt: InstallPrompt | null; onInstalled: () => void; email: string; onSignOut: () => void }) {
  const { t, language, setLanguage, theme, setTheme } = usePrefs();
  const [installed, setInstalled] = useState(false);
  useEffect(() => setInstalled(isStandalone()), []);

  async function install() {
    if (!p.installPrompt) return;
    await p.installPrompt.prompt();
    await p.installPrompt.userChoice;
    p.onInstalled();
  }

  return (
    <div className="settings-grid">
      <section className="panel settings-panel">
        <div className="panel-heading"><div><h2>{t("รูปลักษณ์", "Appearance")}</h2><p>{t("เลือกธีมที่เหมาะกับการใช้งานของคุณ", "Choose the look that feels right for you")}</p></div></div>
        <div className="choice-grid">
          <button className={`theme-choice ${theme === "light" ? "chosen" : ""}`} onClick={() => setTheme("light")} aria-pressed={theme === "light"}>
            <div className="theme-preview light-preview"><span /><span /><span /></div>
            <b><Sun size={15} /> {t("ธีมสว่าง", "Light")}</b><small>{t("ขาวสะอาด ทอง และดำ", "Clean white, gold and black")}</small>
          </button>
          <button className={`theme-choice ${theme === "dark" ? "chosen" : ""}`} onClick={() => setTheme("dark")} aria-pressed={theme === "dark"}>
            <div className="theme-preview dark-preview"><span /><span /><span /></div>
            <b><Moon size={15} /> {t("ธีมมืด", "Dark")}</b><small>{t("เหมาะกับที่แสงน้อย", "Comfortable in low light")}</small>
          </button>
        </div>
      </section>

      <section className="panel settings-panel">
        <div className="panel-heading"><div><h2>{t("ภาษา", "Language")}</h2><p>{t("เลือกภาษาที่ใช้แสดงผลทั่วทั้งแอป", "Choose the language used across the app")}</p></div></div>
        <div className="language-options">
          <button className={`language-choice ${language === "th" ? "chosen" : ""}`} onClick={() => setLanguage("th")} aria-pressed={language === "th"}><span className="flag">TH</span><span><b>ภาษาไทย</b><small>Thai</small></span><span className="choice-check">{language === "th" ? "✓" : ""}</span></button>
          <button className={`language-choice ${language === "en" ? "chosen" : ""}`} onClick={() => setLanguage("en")} aria-pressed={language === "en"}><span className="flag">EN</span><span><b>English</b><small>อังกฤษ</small></span><span className="choice-check">{language === "en" ? "✓" : ""}</span></button>
        </div>
      </section>

      {!installed && (
        <section className="panel settings-panel span-2">
          <div className="panel-heading"><div><h2>{t("ติดตั้งเป็นแอป", "Install as an app")}</h2><p>{t("เปิดได้จากหน้าจอโฮมแบบเต็มจอ เหมือนแอปทั่วไป", "Open it full-screen from your home screen like any app")}</p></div></div>
          {isIOS() ? (
            <ol className="install-steps">
              <li><Share size={17} /><span>{t("แตะปุ่ม แชร์ ที่แถบด้านล่างของ Safari", "Tap the Share button in Safari's toolbar")}</span></li>
              <li><SquarePlus size={17} /><span>{t("เลือก “เพิ่มลงในหน้าจอโฮม”", "Choose “Add to Home Screen”")}</span></li>
              <li><Download size={17} /><span>{t("แตะ “เพิ่ม” แล้วเปิดแอป จดดี จากหน้าจอโฮม", "Tap “Add”, then open JotDee from your home screen")}</span></li>
            </ol>
          ) : p.installPrompt ? (
            <button className="primary-btn" onClick={install}><Download size={17} />{t("ติดตั้งแอป จดดี", "Install JotDee")}</button>
          ) : (
            <p className="muted">{t("เปิดเมนูของเบราว์เซอร์แล้วเลือก “ติดตั้งแอป” หรือ “เพิ่มลงในหน้าจอหลัก”", "Open your browser menu and choose “Install app” or “Add to Home screen”.")}</p>
          )}
        </section>
      )}

      <section className="panel settings-panel span-2">
        <div className="panel-heading"><div><h2>{t("บัญชี", "Account")}</h2><p>{p.email}</p></div><button className="soft-btn" onClick={p.onSignOut}><LogOut size={16} />{t("ออกจากระบบ", "Sign out")}</button></div>
      </section>

      <div className="settings-footnote"><ShieldCheck size={17} />{t("การตั้งค่าธีมและภาษาจะถูกบันทึกไว้ในอุปกรณ์นี้โดยอัตโนมัติ", "Theme and language are saved automatically on this device.")}</div>
    </div>
  );
}
