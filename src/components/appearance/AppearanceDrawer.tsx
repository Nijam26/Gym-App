import { Moon, Palette, RotateCcw, Sun } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAppearance } from '../../context/AppearanceContext';
import { ACCENT_PRESETS, BACKGROUND_PRESETS, DESIGN_PRESETS, SIDEBAR_PRESETS } from '../../lib/appearance';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Overlay';

export function AppearanceDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const { appearance, updateAppearance, resetAppearance } = useAppearance();

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Appearance"
      description="Choose your own mode, accent, background and background design. Changes apply immediately."
      size="md"
    >
      <div className="drawer-form">
        <div className="drawer-body">
          <section className="appearance-section">
            <div className="appearance-section__heading">
              <h3 className="appearance-section__title">Mode</h3>
              <p>Dark for low-light rooms, light for bright spaces.</p>
            </div>
            <div className="appearance-mode" role="group" aria-label="Theme mode">
              <button
                type="button"
                className={`appearance-mode__option${appearance.theme === 'dark' ? ' appearance-mode__option--selected' : ''}`}
                aria-pressed={appearance.theme === 'dark'}
                onClick={() => updateAppearance({ theme: 'dark' })}
              >
                <span className="appearance-mode__option-title">
                  <Moon size={18} aria-hidden="true" />
                  <span>Dark</span>
                </span>
                <small>Charcoal surfaces</small>
              </button>
              <button
                type="button"
                className={`appearance-mode__option${appearance.theme === 'light' ? ' appearance-mode__option--selected' : ''}`}
                aria-pressed={appearance.theme === 'light'}
                onClick={() => updateAppearance({ theme: 'light' })}
              >
                <span className="appearance-mode__option-title">
                  <Sun size={18} aria-hidden="true" />
                  <span>Light</span>
                </span>
                <small>Bright surfaces</small>
              </button>
            </div>
          </section>

          <section className="appearance-section">
            <div className="appearance-section__heading">
              <h3 className="appearance-section__title">Accent color</h3>
              <p>Used for buttons, highlights, charts and focus rings.</p>
            </div>
            <div className="appearance-swatches" role="group" aria-label="Accent color">
              {ACCENT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`appearance-swatch${appearance.accent === preset.id ? ' appearance-swatch--selected' : ''}`}
                  aria-pressed={appearance.accent === preset.id}
                  aria-label={`${preset.label} accent`}
                  onClick={() => updateAppearance({ accent: preset.id })}
                >
                  <span className="appearance-swatch__dot" style={{ backgroundColor: preset.color }} aria-hidden="true" />
                  <span className="appearance-swatch__label">{preset.label}</span>
                </button>
              ))}
              <button
                type="button"
                className={`appearance-swatch${appearance.accent === 'custom' ? ' appearance-swatch--selected' : ''}`}
                aria-pressed={appearance.accent === 'custom'}
                aria-label="Custom accent"
                onClick={() => updateAppearance({ accent: 'custom' })}
              >
                <span
                  className="appearance-swatch__dot appearance-swatch__dot--custom"
                  style={{ backgroundColor: appearance.customAccent }}
                  aria-hidden="true"
                />
                <span className="appearance-swatch__label">Custom</span>
              </button>
            </div>
            <label className="appearance-custom-color">
              <span className="appearance-custom-color__label">Pick a custom color</span>
              <input
                type="color"
                value={appearance.customAccent}
                aria-label="Pick custom accent color"
                onChange={(event) => updateAppearance({ accent: 'custom', customAccent: event.target.value })}
              />
              <code>{appearance.customAccent.toUpperCase()}</code>
            </label>
          </section>

          <section className="appearance-section">
            <div className="appearance-section__heading">
              <h3 className="appearance-section__title">Background</h3>
              <p>Change the page backdrop while keeping cards easy to read. Custom colors adjust backdrop text for contrast.</p>
            </div>
            <div className="appearance-backgrounds" role="group" aria-label="Page background">
              {BACKGROUND_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`appearance-background${appearance.background === preset.id ? ' appearance-background--selected' : ''}`}
                  aria-pressed={appearance.background === preset.id}
                  aria-label={`${preset.label} background`}
                  onClick={() => updateAppearance({ background: preset.id })}
                >
                  <span
                    className="appearance-background__swatch"
                    style={{ backgroundColor: preset[appearance.theme] }}
                    aria-hidden="true"
                  />
                  <span className="appearance-background__label">{preset.label}</span>
                </button>
              ))}
              <button
                type="button"
                className={`appearance-background${appearance.background === 'custom' ? ' appearance-background--selected' : ''}`}
                aria-pressed={appearance.background === 'custom'}
                aria-label="Custom background color"
                onClick={() => updateAppearance({ background: 'custom' })}
              >
                <span
                  className="appearance-background__swatch"
                  style={{ backgroundColor: appearance.customBackground }}
                  aria-hidden="true"
                />
                <span className="appearance-background__label">Custom</span>
              </button>
            </div>
            <label className="appearance-custom-color">
              <span className="appearance-custom-color__label">Pick a custom background color</span>
              <input
                type="color"
                value={appearance.customBackground}
                aria-label="Pick custom background color"
                onChange={(event) => updateAppearance({ background: 'custom', customBackground: event.target.value })}
              />
              <code>{appearance.customBackground.toUpperCase()}</code>
            </label>
          </section>

          <section className="appearance-section">
            <div className="appearance-section__heading">
              <h3 className="appearance-section__title">Background design</h3>
              <p>Add a subtle pattern behind the workspace.</p>
            </div>
            <div className="appearance-designs" role="group" aria-label="Background design">
              {DESIGN_PRESETS.map((design) => (
                <button
                  key={design.id}
                  type="button"
                  className={`appearance-design${appearance.design === design.id ? ' appearance-design--selected' : ''}`}
                  aria-pressed={appearance.design === design.id}
                  onClick={() => updateAppearance({ design: design.id })}
                >
                  <span
                    className={`appearance-design__preview appearance-design__preview--${design.id}`}
                    aria-hidden="true"
                  />
                  <span className="appearance-design__label">{design.label}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="appearance-section">
            <div className="appearance-section__heading">
              <h3 className="appearance-section__title">Sidebar color</h3>
              <p>Change the navigation panel independently of the page background. Text contrast adjusts automatically.</p>
            </div>
            <div className="appearance-backgrounds" role="group" aria-label="Sidebar color">
              {SIDEBAR_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`appearance-background${appearance.sidebar === preset.id ? ' appearance-background--selected' : ''}`}
                  aria-pressed={appearance.sidebar === preset.id}
                  aria-label={`${preset.label} sidebar`}
                  onClick={() => updateAppearance({ sidebar: preset.id })}
                >
                  <span
                    className="appearance-background__swatch"
                    style={{ backgroundColor: preset[appearance.theme] }}
                    aria-hidden="true"
                  />
                  <span className="appearance-background__label">{preset.label}</span>
                </button>
              ))}
              <button
                type="button"
                className={`appearance-background${appearance.sidebar === 'custom' ? ' appearance-background--selected' : ''}`}
                aria-pressed={appearance.sidebar === 'custom'}
                aria-label="Custom sidebar color"
                onClick={() => updateAppearance({ sidebar: 'custom' })}
              >
                <span
                  className="appearance-background__swatch"
                  style={{ backgroundColor: appearance.customSidebar }}
                  aria-hidden="true"
                />
                <span className="appearance-background__label">Custom</span>
              </button>
            </div>
            <label className="appearance-custom-color">
              <span className="appearance-custom-color__label">Pick a custom sidebar color</span>
              <input
                type="color"
                value={appearance.customSidebar}
                aria-label="Pick custom sidebar color"
                onChange={(event) => updateAppearance({ sidebar: 'custom', customSidebar: event.target.value })}
              />
              <code>{appearance.customSidebar.toUpperCase()}</code>
            </label>
          </section>

          <div className="appearance-note">
            <Palette size={15} aria-hidden="true" />
            <span>
              Saved for <strong>{user.fullName}</strong> on this browser. Other users keep their own appearance.
            </span>
          </div>
        </div>

        <div className="drawer-actions">
          <Button
            variant="secondary"
            icon={<RotateCcw size={15} aria-hidden="true" />}
            onClick={resetAppearance}
          >
            Reset
          </Button>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Drawer>
  );
}
