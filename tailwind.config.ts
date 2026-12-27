import type { Config } from 'tailwindcss';
import colors from 'tailwindcss/colors';
import containerQueries from '@tailwindcss/container-queries';

export default {
  content: ['./src/**/*.{svelte,ts,html}'],
  darkMode: 'class',
  theme: {
    extend: {
      zIndex: {
        'typing-surface': '-50',
        'grid-decor': '10',
        'overlay': '40',
        'toast': '50',
      },
      /* Semantic theme tokens (architecture.md §11, Style vocabulary): the
         theme-flipping members are var-backed by app.css's --c-* family
         (light values in :root, dark overrides in .dark). Hilite and the
         grid's paper/ink are var-backed per the 2026-12-26 amendment — the
         former grid-stays-light scope of 2026-12-24 is dead: the puzzle's
         paper now darkens with the chrome, and all ink on it is white in
         dark mode. The solid action hues' DEFAULT/hover members are
         var-backed too, per the doc's 2026-12-27 solid-hue amendment (dark
         mode = custom desaturated dusted pairs, the recorded re-pick after
         the 400/300 shades previewed too vibrant; hover lightens);
         --c-on-solid, the ink on them, is recipe-internal in app.css, not
         a Tailwind token. The accent rings and Grid's bg-black blocks and border-*
         boundaries still stay literal (black reads on the grey paper).
         Var-backed tokens take no Tailwind opacity modifiers. The text
         trio's keys are strong/body/muted so the class names read
         text-strong/text-body/text-muted. surface-strong started
         recipe-only (.btn-secondary in app.css) and was promoted to a
         token when the sweep found a component site needing it
         (BuilderToolbar's inactive preview). */
      colors: {
        page: 'var(--c-page)',
        surface: 'var(--c-surface)',
        'surface-alt': 'var(--c-surface-alt)',
        'surface-strong': 'var(--c-surface-strong)',
        line: 'var(--c-line)',
        'line-soft': 'var(--c-line-soft)',
        strong: 'var(--c-text-strong)',
        body: 'var(--c-text-body)',
        muted: 'var(--c-text-muted)',
        grid: { paper: 'var(--c-grid-paper)', ink: 'var(--c-grid-ink)', space: 'var(--c-grid-space)' },
        primary: { DEFAULT: 'var(--c-primary)', hover: 'var(--c-primary-hover)' },
        success: {
          DEFAULT: 'var(--c-success)',
          hover: 'var(--c-success-hover)',
          soft: 'var(--c-success-soft)',
          'soft-text': 'var(--c-success-soft-text)',
          border: 'var(--c-success-border)',
        },
        danger: {
          DEFAULT: 'var(--c-danger)',
          hover: 'var(--c-danger-hover)',
          soft: 'var(--c-danger-soft)',
          'soft-text': 'var(--c-danger-soft-text)',
          border: 'var(--c-danger-border)',
        },
        warning: {
          DEFAULT: 'var(--c-warning)',
          hover: 'var(--c-warning-hover)',
          soft: 'var(--c-warning-soft)',
          'soft-text': 'var(--c-warning-soft-text)',
          border: 'var(--c-warning-border)',
        },
        info: {
          DEFAULT: colors.blue[600],
          soft: 'var(--c-info-soft)',
          'soft-text': 'var(--c-info-soft-text)',
          border: 'var(--c-info-border)',
        },
        tool: { DEFAULT: 'var(--c-tool)', hover: 'var(--c-tool-hover)' },
        hilite: { selected: 'var(--c-hilite-selected)', word: 'var(--c-hilite-word)' },
        accent: {
          join: colors.blue[400],
          reattach: colors.amber[400],
          'join-surface': 'var(--c-accent-join-surface)',
          'reattach-surface': 'var(--c-accent-reattach-surface)',
        },
      },
    },
  },
  plugins: [containerQueries]
} satisfies Config;
