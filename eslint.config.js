import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores([
    'dist',
    'server/dist',
    'recorder/dist',
    'tests/dist',
    'playwright-report',
    'test-results',
    'cypress/videos',
    'cypress/screenshots',
  ]),

  // =========================================================================
  // FRONTEND (React 19 + Vite 8 + FSD v2.1)
  // =========================================================================
  {
    files: ['src/**/*.{ts,tsx}', 'shared/*.ts'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@contracts/node/*', '@contracts/node/**', '**/shared/node/*'],
              message: 'Frontend (trình duyệt) không được import helper thuần Node trong shared/node/.',
            },
          ],
        },
      ],
    },
  },
  // FSD v2.1 Boundary Guard #1: Tầng features không được import từ pages hoặc import chéo feature khác
  {
    files: ['src/features/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@contracts/node/*', '@contracts/node/**', '**/shared/node/*'],
              message: 'Frontend (trình duyệt) không được import helper thuần Node trong shared/node/.',
            },
            {
              group: ['@/pages/*', '@/pages/**', '../pages/*', '../../pages/*', '../../../pages/*'],
              message: 'FSD v2.1: Tầng features không được import từ tầng pages.',
            },
            {
              group: [
                '@/features/*',
                '@/features/**',
                '../addressbook/*',
                '../admin/*',
                '../auth/*',
                '../calendar/*',
                '../cluster/*',
                '../dev-studio/*',
                '../monitor/*',
                '../operations/*',
                '../ops-toolbar/*',
                '../participants/*',
                '../recordings/*',
                '../stage/*',
                '../workspace/*',
                '../../addressbook/*',
                '../../admin/*',
                '../../auth/*',
                '../../calendar/*',
                '../../cluster/*',
                '../../dev-studio/*',
                '../../monitor/*',
                '../../operations/*',
                '../../ops-toolbar/*',
                '../../participants/*',
                '../../recordings/*',
                '../../stage/*',
                '../../workspace/*',
              ],
              message:
                'FSD v2.1: Cấm import chéo giữa các slice trong features/. Hãy ghép nối ở tầng pages/.',
            },
          ],
        },
      ],
    },
  },
  // FSD v2.1 Boundary Guard #2: Các tầng nền FE không được import ngược từ features/pages
  {
    files: [
      'src/hooks/**/*.{ts,tsx}',
      'src/context/**/*.{ts,tsx}',
      'src/services/**/*.{ts,tsx}',
      'src/utils/**/*.{ts,tsx}',
      'src/types/**/*.{ts,tsx}',
      'src/constants/**/*.{ts,tsx}',
      'src/styles/**/*.{ts,tsx}',
      'src/config/**/*.{ts,tsx}',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@contracts/node/*', '@contracts/node/**', '**/shared/node/*'],
              message: 'Frontend (trình duyệt) không được import helper thuần Node trong shared/node/.',
            },
            {
              group: [
                '@/features/*',
                '@/features/**',
                '@/pages/*',
                '@/pages/**',
                '../features/*',
                '../../features/*',
                '../../../features/*',
                '../pages/*',
                '../../pages/*',
                '../../../pages/*',
              ],
              message: 'FSD v2.1: Tầng nền không được import ngược từ features/ hoặc pages/.',
            },
          ],
        },
      ],
    },
  },

  // =========================================================================
  // BACKEND & RECORDER & SHARED NODE (Node.js ESM + Clean/Hexagonal Architecture)
  // =========================================================================
  {
    files: ['server/src/**/*.ts', 'recorder/src/**/*.ts', 'shared/node/**/*.ts', 'vite.config.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  // Clean Architecture Guard #1 (Server): domain/ không phụ thuộc application, http, ws, infra hay config
  {
    files: ['server/src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../application/*', '../http/*', '../ws/*', '../infra/*', '../config*'],
              message: 'Clean Architecture: server/src/domain/ phải thuần nghiệp vụ, không import tầng ngoài.',
            },
          ],
        },
      ],
    },
  },
  // Clean Architecture Guard #2 (Server): application/ không phụ thuộc tầng transport (http/ws)
  {
    files: ['server/src/application/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../http/*', '../ws/*', '../../http/*', '../../ws/*'],
              message: 'Clean Architecture: server/src/application/ không được import từ tầng transport (http/ws).',
            },
          ],
        },
      ],
    },
  },
  // Clean Architecture Guard #3 (Server): http/ & ws/ không truy cập thẳng infra/storage (phải đi qua application/)
  {
    files: ['server/src/http/**/*.ts', 'server/src/ws/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../infra/storage/*', '../../infra/storage/*'],
              message: 'Clean Architecture: tầng http/ws không được gọi trực tiếp infra/storage/. Hãy đi qua application/.',
            },
          ],
        },
      ],
    },
  },
  // Hexagonal Guard #4 (Recorder): domain/ không phụ thuộc sip, media, http, application, infra
  {
    files: ['recorder/src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../sip/*', '../media/*', '../http/*', '../application/*', '../infra/*'],
              message: 'Hexagonal Architecture: recorder/src/domain/ không được import từ các tầng adapter/application.',
            },
          ],
        },
      ],
    },
  },
  // Hexagonal Guard #5 (Recorder): sip/ chỉ giao tiếp qua domain/ports, không import CallMedia hay SessionManager
  {
    files: ['recorder/src/sip/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../media/callMedia*', '../application/*', '../http/*', '../infra/*'],
              message: 'Hexagonal Architecture: recorder/src/sip/ chỉ giao tiếp qua domain/ports.ts, không import CallMedia/SessionManager.',
            },
          ],
        },
      ],
    },
  },
  // =========================================================================
  // AUTOMATED TESTS (TypeScript: Node node:test + Cypress E2E)
  // =========================================================================
  {
    files: ['tests/**/*.ts', 'cypress.config.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['cypress/e2e/**/*.cy.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: {
        ...globals.browser,
        cy: 'readonly',
        Cypress: 'readonly',
        describe: 'readonly',
        it: 'readonly',
        before: 'readonly',
        beforeEach: 'readonly',
        after: 'readonly',
        afterEach: 'readonly',
        expect: 'readonly',
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
])
