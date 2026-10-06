import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Moon, Paintbrush, Palette, Sparkles, Sun } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { getThemePreference, saveThemePreference } from "@/lib/theme-preferences.functions";
import {
  applyTheme,
  cacheTheme,
  DEFAULT_CUSTOM_THEME,
  normalizeThemePreference,
  readCachedTheme,
  THEME_CHANGE_EVENT,
  type CustomTheme,
  type ThemeMode,
  type ThemePreference,
  type ThemeRole,
} from "@/lib/theme";
import { cn } from "@/lib/utils";

const THEMES = [
  { value: "normal", label: "Light Mode", icon: Sun, swatch: "#ffffff" },
  { value: "dark", label: "Dark Mode", icon: Moon, swatch: "#27272a" },
  { value: "soft-purple", label: "Soft Purple", icon: Palette, swatch: "#8b5cf6" },
  { value: "deep-purple", label: "Deep Purple", icon: Sparkles, swatch: "#3b0764" },
  {
    value: "custom",
    label: "Custom Mode",
    icon: Paintbrush,
    swatch: "linear-gradient(135deg, #ec4899, #8b5cf6, #2563eb)",
  },
] as const satisfies ReadonlyArray<{
  value: ThemeMode;
  label: string;
  icon: typeof Sun;
  swatch: string;
}>;

const FALLBACK_PREFERENCE: ThemePreference = {
  mode: "normal",
  custom: DEFAULT_CUSTOM_THEME,
};

interface ThemeMenuProps {
  showLabel?: boolean;
  role?: ThemeRole;
  token?: string;
  identityKey?: string;
}

function ColorField({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex items-center gap-3 rounded-xl border bg-card p-3 transition-colors hover:bg-muted/40">
      <input
        type="color"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="size-11 shrink-0 cursor-pointer rounded-lg border bg-transparent p-1"
        aria-label={label}
      />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </span>
      <code className="hidden rounded-md bg-muted px-2 py-1 text-[11px] uppercase sm:block">
        {value}
      </code>
    </label>
  );
}

export function ThemeMenu({
  showLabel = false,
  role = "staff",
  token,
  identityKey,
}: ThemeMenuProps) {
  const queryClient = useQueryClient();
  const loadPreference = useServerFn(getThemePreference);
  const persistPreference = useServerFn(saveThemePreference);
  const [menuOpen, setMenuOpen] = useState(false);
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [preference, setPreference] = useState<ThemePreference>(FALLBACK_PREFERENCE);
  const [draft, setDraft] = useState<CustomTheme>(DEFAULT_CUSTOM_THEME);
  const beforeCustomize = useRef<ThemePreference>(FALLBACK_PREFERENCE);
  const savedCustomizer = useRef(false);
  const cacheIdentity = identityKey ?? (token ? token.slice(-12) : undefined);

  const queryKey = ["theme-preference", role, token ?? "session"] as const;
  const remotePreference = useQuery({
    queryKey,
    queryFn: () => loadPreference({ data: { role, token } }),
    staleTime: 5 * 60_000,
    retry: false,
  });

  const saveMutation = useMutation({
    mutationFn: (next: ThemePreference) =>
      persistPreference({ data: { role, token, mode: next.mode, custom: next.custom } }),
    onSuccess: (_result, next) => {
      queryClient.setQueryData(queryKey, next);
    },
    onError: () => {
      toast.error("Theme applied on this device, but it could not be synced to your account.");
    },
  });

  function applyAndCache(next: ThemePreference, broadcast = true) {
    setPreference(next);
    applyTheme(next);
    cacheTheme(next, role, cacheIdentity);
    if (broadcast) {
      window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: next }));
    }
  }

  useEffect(() => {
    const cached = readCachedTheme(role, cacheIdentity) ?? FALLBACK_PREFERENCE;
    applyAndCache(cached, false);

    function syncTheme(event: Event) {
      const next = normalizeThemePreference((event as CustomEvent).detail);
      if (!next) return;
      setPreference(next);
      applyTheme(next);
      cacheTheme(next, role, cacheIdentity);
    }

    window.addEventListener(THEME_CHANGE_EVENT, syncTheme);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, syncTheme);
    // The identity is stable for the life of a portal page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, token, identityKey, cacheIdentity]);

  useEffect(() => {
    const next = normalizeThemePreference(remotePreference.data);
    if (!next || customizerOpen) return;
    applyAndCache(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remotePreference.data]);

  useEffect(() => {
    if (!customizerOpen) return;
    const next = { mode: "custom", custom: draft } satisfies ThemePreference;
    applyTheme(next);
  }, [customizerOpen, draft]);

  function save(next: ThemePreference) {
    applyAndCache(next);
    saveMutation.mutate(next);
  }

  function selectTheme(mode: ThemeMode) {
    setMenuOpen(false);
    if (mode === "custom") {
      beforeCustomize.current = preference;
      savedCustomizer.current = false;
      setDraft(preference.custom);
      setCustomizerOpen(true);
      return;
    }
    save({ mode, custom: preference.custom });
  }

  function closeCustomizer(open: boolean) {
    setCustomizerOpen(open);
    if (!open && !savedCustomizer.current) {
      applyAndCache(beforeCustomize.current);
    }
  }

  function confirmCustomTheme() {
    const next = { mode: "custom", custom: draft } satisfies ThemePreference;
    savedCustomizer.current = true;
    setCustomizerOpen(false);
    save(next);
    toast.success("Your custom theme has been saved.");
  }

  const current = THEMES.find((item) => item.value === preference.mode) ?? THEMES[0];
  const CurrentIcon = current.icon;

  return (
    <>
      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size={showLabel ? "sm" : "icon"}
            className={cn(
              "rounded-full bg-background shadow-sm",
              showLabel ? "w-full gap-2" : "size-10",
            )}
            aria-label={`Theme: ${current.label}`}
          >
            <CurrentIcon className="size-4" />
            {showLabel && <span>{current.label}</span>}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" sideOffset={8} className="w-56 rounded-2xl p-2">
          <div className="px-2 pb-2 pt-1 text-xs font-semibold text-muted-foreground">
            Theme mode
          </div>
          {THEMES.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => selectTheme(item.value)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted",
                  preference.mode === item.value && "bg-muted font-medium",
                )}
              >
                <span className="size-3 rounded-full border" style={{ background: item.swatch }} />
                <Icon className="size-4 text-muted-foreground" />
                <span className="flex-1">{item.label}</span>
                {preference.mode === item.value && <Check className="size-4" />}
              </button>
            );
          })}
          {remotePreference.isError && (
            <p className="px-2 pb-1 pt-2 text-[11px] text-muted-foreground">
              Account sync is unavailable. Changes will still be kept on this device.
            </p>
          )}
        </PopoverContent>
      </Popover>

      <Dialog open={customizerOpen} onOpenChange={closeCustomizer}>
        <DialogContent className="max-w-xl rounded-2xl p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Paintbrush className="size-5 text-primary" /> Customize your theme
            </DialogTitle>
            <DialogDescription>
              Changes preview instantly and affect only your account. Buttons, borders, and hover
              colors are created automatically from your choices.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-2.5 py-1 sm:grid-cols-2">
            <ColorField
              label="Page background"
              description="Main workspace color"
              value={draft.background}
              onChange={(background) => setDraft((current) => ({ ...current, background }))}
            />
            <ColorField
              label="Cards and surfaces"
              description="Panels, menus, and dialogs"
              value={draft.card}
              onChange={(card) => setDraft((current) => ({ ...current, card }))}
            />
            <ColorField
              label="Text"
              description="Main content color"
              value={draft.foreground}
              onChange={(foreground) => setDraft((current) => ({ ...current, foreground }))}
            />
            <ColorField
              label="Primary accent"
              description="Buttons, links, and focus"
              value={draft.primary}
              onChange={(primary) => setDraft((current) => ({ ...current, primary }))}
            />
            <div className="sm:col-span-2">
              <ColorField
                label="Sidebar"
                description="Navigation background; its text stays readable automatically"
                value={draft.sidebar}
                onChange={(sidebar) => setDraft((current) => ({ ...current, sidebar }))}
              />
            </div>
          </div>

          <div className="rounded-xl border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">Live preview</p>
                <p className="text-xs text-muted-foreground">This dialog is using your choices.</p>
              </div>
              <span className="rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">
                Primary
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full w-2/3 rounded-full bg-primary" />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:space-x-0">
            <Button variant="ghost" onClick={() => setDraft(DEFAULT_CUSTOM_THEME)}>
              Reset colors
            </Button>
            <Button variant="outline" onClick={() => closeCustomizer(false)}>
              Cancel
            </Button>
            <Button onClick={confirmCustomTheme} disabled={saveMutation.isPending}>
              Save custom theme
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
