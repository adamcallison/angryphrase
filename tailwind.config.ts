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
         (light values in :root, dark overrides in .dark). The solid
         600-shade action hues and text-white on them are correct in both
         modes and stay literal; so do hilite and the accent rings — the
         grid stays light (human decision 2026-12-24), and Grid's literals
         are deliberately NOT tokenized. Var-backed tokens take no Tailwind
         opacity modifiers. The text trio's keys are strong/body/muted so
         the class names read text-strong/text-body/text-muted.
         surface-strong started recipe-only (.btn-secondary in app.css)
         and was promoted to a token when the sweep found a component
         site needing it (BuilderToolbar's inactive preview). */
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
        primary: { DEFAULT: colors.blue[600], hover: colors.blue[700] },
        success: {
          DEFAULT: colors.green[600],
          hover: colors.green[700],
          soft: 'var(--c-success-soft)',
          'soft-text': 'var(--c-success-soft-text)',
          border: 'var(--c-success-border)',
        },
        danger: {
          DEFAULT: colors.red[600],
          hover: colors.red[700],
          soft: 'var(--c-danger-soft)',
          'soft-text': 'var(--c-danger-soft-text)',
          border: 'var(--c-danger-border)',
        },
        warning: {
          DEFAULT: colors.amber[600],
          hover: colors.amber[700],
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
        tool: { DEFAULT: colors.purple[600], hover: colors.purple[700] },
        hilite: { selected: colors.yellow[400], word: colors.yellow[100] },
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
