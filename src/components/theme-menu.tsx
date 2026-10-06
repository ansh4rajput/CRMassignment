import { Check, Moon, Palette, Sparkles, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const THEME_STORAGE_KEY = "assignment-crm-theme";
const THEMES = [
  { value: "normal", label: "Normal", icon: Sun, swatch: "bg-white" },
  { value: "dark", label: "Dark Mode", icon: Moon, swatch: "bg-zinc-800" },
  { value: "soft-purple", label: "Soft Purple", icon: Palette, swatch: "bg-violet-500" },
  { value: "deep-purple", label: "Deep Purple", icon: Sparkles, swatch: "bg-purple-950" },
] as const;

type ThemeMode = (typeof THEMES)[number]["value"];

function isThemeMode(value: string | null): value is ThemeMode {
  return THEMES.some((theme) => theme.value === value);
}

function applyTheme(theme: ThemeMode) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme !== "normal");
  root.classList.toggle("theme-soft-purple", theme === "soft-purple");
  root.classList.toggle("theme-deep-purple", theme === "deep-purple");
  root.dataset.theme = theme;
}

export function ThemeMenu({ showLabel = false }: { showLabel?: boolean }) {
  const [theme, setTheme] = useState<ThemeMode>("normal");

  useEffect(() => {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    const initial = isThemeMode(saved) ? saved : "normal";
    setTheme(initial);
    applyTheme(initial);
  }, []);

  function selectTheme(value: ThemeMode) {
    setTheme(value);
    window.localStorage.setItem(THEME_STORAGE_KEY, value);
    applyTheme(value);
  }

  const current = THEMES.find((item) => item.value === theme) ?? THEMES[0];
  const CurrentIcon = current.icon;

  return (
    <Popover>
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
      <PopoverContent align="end" sideOffset={8} className="w-52 rounded-2xl p-2">
        <div className="px-2 pb-2 pt-1 text-xs font-semibold text-muted-foreground">Theme mode</div>
        {THEMES.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => selectTheme(item.value)}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted",
                theme === item.value && "bg-muted font-medium",
              )}
            >
              <span className={cn("size-3 rounded-full border", item.swatch)} />
              <Icon className="size-4 text-muted-foreground" />
              <span className="flex-1">{item.label}</span>
              {theme === item.value && <Check className="size-4" />}
            </button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}
