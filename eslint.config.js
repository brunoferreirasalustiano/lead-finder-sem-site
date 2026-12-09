import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/coverage/**',
      'eslint.config.js',
      'scripts/*.ts',
      'scripts/external-homologation-probe.mjs',
      'scripts/database/*.ts',
      'scripts/restore-suppression/*.ts',
      'deploy/supabase/functions/**/*.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['*.js', '*.ts', 'scripts/*.js', 'scripts/*.ts'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: { '@typescript-eslint/no-misused-promises': 'off' },
  },
  {
    ...tseslint.configs.disableTypeChecked,
    files: ['scripts/assert-hml-database-target.js'],
    languageOptions: { parserOptions: { projectService: false } },
  },
  prettier,
);
