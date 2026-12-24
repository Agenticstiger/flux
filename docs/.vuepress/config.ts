import { defineUserConfig } from 'vuepress'
import { defaultTheme } from '@vuepress/theme-default'
import { viteBundler } from '@vuepress/bundler-vite'
import { searchPlugin } from '@vuepress/plugin-search'
import { seoPlugin } from '@vuepress/plugin-seo'
import { sitemapPlugin } from '@vuepress/plugin-sitemap'
import { markdownChartPlugin } from '@vuepress/plugin-markdown-chart'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
// The origin and the base are kept apart on purpose. The sitemap and SEO
// plugins build every address as `hostname + base + path`, so a hostname that
// already ends in the base doubles it (/flux/flux/sitemap.xml in robots.txt).
const ORIGIN = 'https://agenticstiger.github.io'
const BASE = '/flux/'
const SITE = `${ORIGIN}${BASE}`
const SITE_DESCRIPTION =
  'The open, declarative standard for governed synthetic customer universes, and the discovery-side sibling of FLUID.'
const HOME_TITLE = 'FLUX: Governed Synthetic Universes, Declared'

const CONCEPTS_SIDEBAR = [
  {
    text: 'Concepts',
    children: [
      '/concepts/README.md',
      '/concepts/families.md',
      '/concepts/seam.md',
      '/concepts/determinism-governance.md',
      '/concepts/runtime.md',
      '/reconciliation.md',
    ],
  },
]

// Wraps every Markdown table in a focusable, labelled scroll region, so a table
// wider than the column can be scrolled from the keyboard. The label is the text
// of the nearest heading above the table, or "Table" when there is none.
const headingText = (inline: any): string =>
  (inline?.children ?? [])
    .map((t: any) =>
      t.type === 'text' || t.type === 'code_inline' || t.type === 'image'
        ? t.content
        : t.type === 'softbreak' || t.type === 'hardbreak'
          ? ' '
          : '',
    )
    .join('')
    .replace(/\s+/g, ' ')
    .trim()

const wrapTables = (md: any): void => {
  md.core.ruler.push('flux_table_region', (state: any) => {
    let heading = ''
    let seen = 0
    state.tokens.forEach((token: any, i: number) => {
      if (token.type === 'heading_open') {
        heading = headingText(state.tokens[i + 1])
        seen = 0
      } else if (token.type === 'table_open') {
        seen += 1
        const base = heading || 'Table'
        token.meta = { ...token.meta, label: seen > 1 ? `${base}, table ${seen}` : base }
      }
    })
  })

  const open = md.renderer.rules.table_open
  const close = md.renderer.rules.table_close
  md.renderer.rules.table_open = (tokens: any[], idx: number, options: any, env: any, self: any) => {
    const label = md.utils.escapeHtml(tokens[idx].meta?.label || 'Table')
    const table = open ? open(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options)
    return `<div class="table-wrapper" role="region" tabindex="0" aria-label="${label}">\n${table}`
  }
  md.renderer.rules.table_close = (tokens: any[], idx: number, options: any, env: any, self: any) => {
    const table = close ? close(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options)
    return `${table}</div>\n`
  }
}

export default defineUserConfig({
  lang: 'en-US',
  title: 'FLUX',
  description: SITE_DESCRIPTION,

  // LOCKED: matches the GitHub Pages project path. Every published schema
  // `$id` (https://agenticstiger.github.io/flux/schema/...) depends on this
  // base. Do not change it without rewriting the schema $id URLs.
  base: BASE,

  clientConfigFile: resolve(__dirname, './client.ts'),
  bundler: viteBundler(),

  shouldPrefetch: false,
  shouldPreload: false,

  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/flux/favicon.svg' }],
    ['meta', { name: 'theme-color', content: '#050813' }],

    // og:title, og:description, og:type, og:url, og:site_name, og:image and the
    // twitter tags are written per page by the SEO plugin below.
    ['meta', { name: 'keywords', content: 'flux, fluid, digital twin, synthetic data, simulation, data products, data contract, deterministic, governance, json schema' }],
  ],

  // The pages under /engine/ are written in the engine's own repository and
  // copied here unchanged. An "Edit this page" link from this repository would
  // edit a copy that the next copy overwrites, and the error and command
  // pages are generated from the code, so those links are switched off.
  extendsMarkdown: wrapTables,

  extendsPage: (page) => {
    if (page.path.startsWith('/engine/')) {
      page.frontmatter.editLink = false
    }
    // The 404 page has no title of its own and is not a page to index.
    if (page.path === '/404.html') {
      page.title = 'Page not found'
      page.data.title = 'Page not found'
      page.frontmatter.head = [['meta', { name: 'robots', content: 'noindex' }]]
    }
  },

  theme: defaultTheme({
    colorMode: 'dark',
    colorModeSwitch: true,
    logo: '/logo-mark.svg',

    navbar: [
      {
        text: 'Guide',
        children: [
          { text: 'Introduction', link: '/guide/' },
          { text: 'Quickstart', link: '/guide/quickstart' },
          { text: 'From Your Data to a Synthetic Copy', link: '/guide/from-your-data' },
        ],
      },
      {
        text: 'Concepts',
        children: [
          { text: 'Two Specs, One Substrate', link: '/concepts/' },
          { text: 'The Six Families', link: '/concepts/families' },
          { text: 'The FLUID Seam', link: '/concepts/seam' },
          { text: 'Deterministic & Governed', link: '/concepts/determinism-governance' },
          { text: 'Runtime & Evidence', link: '/concepts/runtime' },
        ],
      },
      {
        text: 'Schema',
        children: [
          { text: 'Anatomy', link: '/schema/anatomy' },
          { text: 'The Nineteen Kinds', link: '/schema/kinds' },
          { text: 'Versions', link: '/schema/versions' },
          { text: 'Changelog', link: '/schema/changelog' },
          { text: 'JSON Schema 0.6.1', link: 'https://agenticstiger.github.io/flux/schema/flux-schema-0.6.1.json', target: '_blank' },
          { text: 'UI Hints 0.6.1', link: 'https://agenticstiger.github.io/flux/schema/flux-ui-hints-0.6.1.json', target: '_blank' },
          { text: 'Enforcement Contract 0.6.0', link: 'https://agenticstiger.github.io/flux/schema/flux-enforcement-0.6.0.json', target: '_blank' },
          { text: 'Bundle Manifest 0.5.0', link: 'https://agenticstiger.github.io/flux/schema/flux-manifest-0.5.0.json', target: '_blank' },
        ],
      },
      {
        text: 'Engine',
        children: [
          { text: 'Overview', link: '/engine/' },
          { text: 'Tutorial', link: '/engine/tutorial/' },
          { text: 'How-to guides', link: '/engine/how-to/' },
          { text: 'Reference', link: '/engine/reference/' },
          { text: 'Explanation', link: '/engine/explanation/' },
          { text: 'Command line', link: '/engine/reference/cli/' },
          { text: 'Error codes', link: '/engine/reference/errors/' },
          { text: 'Accuracy program', link: '/engine/accuracy/DESIGN' },
        ],
      },
      {
        text: 'More',
        children: [
          {
            text: 'Roadmap',
            children: [
              { text: 'The vNext Plan', link: '/roadmap/' },
              { text: 'The Nine RFCs', link: '/roadmap/rfcs' },
              { text: 'Playback Source (proposed)', link: '/roadmap/rfc-10-playback-source' },
              { text: 'Conformance Profiles', link: '/roadmap/profiles' },
            ],
          },
          { text: 'Examples', link: '/examples/' },
          { text: "What's New", link: '/releases/' },
          { text: 'FLUID', link: 'https://open-data-protocol.github.io/fluid/' },
        ],
      },
    ],

    sidebar: {
      '/guide/': [
        {
          text: 'Guide',
          children: ['/guide/README.md', '/guide/quickstart.md', '/guide/from-your-data.md'],
        },
      ],
      '/concepts/': CONCEPTS_SIDEBAR,
      // The paper-to-schema ledger sits at the top level, so it needs its own key to
      // get the sidebar of the group it belongs to.
      '/reconciliation': CONCEPTS_SIDEBAR,
      '/schema/': [
        {
          text: 'Schema Reference',
          children: [
            '/schema/README.md',
            '/schema/anatomy.md',
            '/schema/kinds.md',
            '/schema/versions.md',
            '/schema/changelog.md',
          ],
        },
      ],
      // One address per page is a promise: the engine prints
      // /engine/reference/errors/FLX-nnnn.html and /engine/reference/cli/<command>.html
      // in its output, so these paths must not move.
      '/engine/': [
        '/engine/README.md',
        {
          text: 'Tutorial',
          link: '/engine/tutorial/',
          children: [
            '/engine/tutorial/first-evidence-pack.md',
            '/engine/tutorial/a-living-clone.md',
            '/engine/tutorial/prove-and-fork-a-living-clone.md',
          ],
        },
        {
          text: 'How-to guides',
          link: '/engine/how-to/',
          children: [
            '/engine/how-to/model-customers.md',
            '/engine/how-to/add-a-journey.md',
            '/engine/how-to/use-the-fluid-seam.md',
            '/engine/how-to/calibrate-from-aggregates.md',
            '/engine/how-to/draw-a-column-given-another.md',
            '/engine/how-to/draw-a-column-given-the-bin-of-another.md',
            '/engine/how-to/draw-number-columns-together.md',
            '/engine/how-to/count-an-event-log.md',
            '/engine/how-to/ship-with-evidence.md',
            '/engine/how-to/write-a-bundle-from-a-profile.md',
            '/engine/how-to/write-a-bundle-from-a-private-release.md',
            '/engine/how-to/score-a-run-against-a-profile.md',
            '/engine/how-to/check-transition-counts-and-day-gaps.md',
            '/engine/how-to/seal-and-score-a-prediction.md',
            '/engine/how-to/forecast-the-next-state.md',
            '/engine/how-to/decide-an-ai-call-against-a-policy.md',
            '/engine/how-to/start-a-clone-from-a-recorded-run.md',
            '/engine/how-to/run-a-clone-in-the-background.md',
            '/engine/how-to/export-a-clone-and-clear-away-forks.md',
            '/engine/how-to/size-and-split-a-run.md',
            '/engine/how-to/publish-a-catalogue.md',
            '/engine/how-to/give-every-parent-its-children.md',
            '/engine/how-to/check-consumer-queries.md',
            '/engine/how-to/fix-values-and-seed-rows.md',
            '/engine/how-to/give-an-entity-a-history.md',
            '/engine/how-to/project-a-history.md',
            '/engine/how-to/keep-dates-inside-their-parents-lifetime.md',
            '/engine/how-to/see-which-names-a-rule-can-use.md',
            '/engine/how-to/load-a-simulation-into-a-database.md',
            '/engine/how-to/stream-a-simulation-into-kafka.md',
            '/engine/how-to/sample-a-contract.md',
            '/engine/how-to/ask-an-installation-what-it-can-do.md',
          ],
        },
        {
          text: 'Reference',
          link: '/engine/reference/',
          children: [
            {
              text: 'Command line',
              link: '/engine/reference/cli/',
              collapsible: true,
              children: [
                '/engine/reference/cli/init.md',
                '/engine/reference/cli/validate.md',
                '/engine/reference/cli/plan.md',
                '/engine/reference/cli/apply.md',
                '/engine/reference/cli/run.md',
                '/engine/reference/cli/verify.md',
                '/engine/reference/cli/ship.md',
                '/engine/reference/cli/boundary.md',
                '/engine/reference/cli/replay.md',
                '/engine/reference/cli/story.md',
                '/engine/reference/cli/calibrate.md',
                '/engine/reference/cli/accuracy.md',
                '/engine/reference/cli/forecast.md',
                '/engine/reference/cli/gate.md',
                '/engine/reference/cli/expr.md',
                '/engine/reference/cli/describe.md',
                '/engine/reference/cli/plugins.md',
                '/engine/reference/cli/explain.md',
                '/engine/reference/cli/sample.md',
                '/engine/reference/cli/clone.md',
                '/engine/reference/cli/models.md',
                '/engine/reference/cli/offline-kit.md',
                '/engine/reference/cli/mcp.md',
              ],
            },
            // The index only: the code pages are reached from it, from the
            // search box, and from the address the engine prints.
            '/engine/reference/errors/README.md',
            '/engine/reference/python-api.md',
            '/engine/reference/schemas.md',
            '/engine/reference/plan-and-run-directory.md',
            '/engine/reference/boundary-counts.md',
            '/engine/reference/boundary-state.md',
            '/engine/reference/how-init-reads-a-profile.md',
            '/engine/reference/sample.md',
            '/engine/reference/events.md',
            '/engine/reference/mcp.md',
            '/engine/reference/glossary.md',
            {
              text: 'Specifications',
              link: '/engine/spec/',
              collapsible: true,
              children: [
                '/engine/spec/KERNEL-SPEC.md',
                '/engine/spec/KERNEL-SPEC-2.md',
                '/engine/spec/SEAM-FIDELITY-SPEC.md',
                '/engine/spec/PROFILE-SPEC.md',
                '/engine/spec/PROFILE-REQUEST-SPEC.md',
                '/engine/spec/clique-selection-for-profilers.md',
                '/engine/spec/SCORECARD-SPEC.md',
                '/engine/spec/CONSUMER-QUERIES-SPEC.md',
                '/engine/spec/SAMPLE-SPEC.md',
                '/engine/spec/PARAMETER-REGISTER-SPEC.md',
                '/engine/spec/EXPR-SPEC.md',
                '/engine/spec/EXPR-SPEC-2.md',
                '/engine/spec/EXPR-SPEC-3.md',
                '/engine/spec/RESULT-SPEC.md',
                '/engine/spec/MODEL-LOCK-SPEC.md',
                '/engine/spec/PRIVACY-STATEMENT-SPEC.md',
                '/engine/spec/OUTCOMES-FOLDER-SPEC.md',
              ],
            },
          ],
        },
        {
          text: 'Explanation',
          link: '/engine/explanation/',
          children: [
            '/engine/explanation/in-plain-words.md',
            '/engine/explanation/architecture.md',
            '/engine/explanation/the-six-step-loop.md',
            '/engine/explanation/determinism-and-the-seed-tree.md',
            '/engine/explanation/how-dependence-is-drawn.md',
            '/engine/explanation/time-in-a-run.md',
            '/engine/explanation/the-seam.md',
            '/engine/explanation/the-evidence-pack.md',
            '/engine/explanation/what-a-profile-publishes.md',
            '/engine/explanation/offline.md',
            '/engine/explanation/compared.md',
          ],
        },
        {
          text: 'Research',
          link: '/engine/research/',
          children: [
            '/engine/research/foundations.md',
            '/engine/research/prior-art.md',
            '/engine/research/benchmarks.md',
            '/engine/research/by-decision.md',
            '/engine/research/references.md',
            '/engine/research/cite.md',
          ],
        },
        {
          text: 'Accuracy program',
          children: [
            '/engine/accuracy/DESIGN.md',
            '/engine/accuracy/REPORT.md',
            '/engine/accuracy/FIDELITY-BENCH.md',
          ],
        },
      ],
      '/roadmap/': [
        {
          text: 'Roadmap',
          children: [
            '/roadmap/README.md',
            '/roadmap/rfcs.md',
            '/roadmap/rfc-10-playback-source.md',
            '/roadmap/profiles.md',
          ],
        },
      ],
      '/examples/': [
        {
          text: 'Examples',
          children: ['/examples/README.md'],
        },
      ],
      '/releases/': [
        {
          text: "What's New",
          children: ['/releases/README.md', '/releases/0.6.1.md', '/releases/0.6.0.md', '/releases/0.5.5.md', '/releases/0.5.4.md', '/releases/0.5.3.md', '/releases/0.5.2.md', '/releases/0.5.1.md', '/releases/0.5.0.md', '/releases/0.4.1.md', '/releases/0.4.0.md', '/releases/0.3.0.md'],
        },
      ],
      '/contributing/': [
        {
          text: 'Project',
          children: ['/contributing/README.md'],
        },
      ],
    },

    repo: 'Agenticstiger/flux',
    docsRepo: 'Agenticstiger/flux',
    docsDir: 'docs',
    docsBranch: 'main',
    editLink: true,
    editLinkText: 'Edit this page on GitHub',
    lastUpdated: true,
    contributors: false,
  }),

  plugins: [
    searchPlugin({
      maxSuggestions: 12,
      hotKeys: ['s', '/'],
    }),
    // Hostname is the origin only: the plugins add the base themselves.
    sitemapPlugin({
      hostname: ORIGIN,
      // The pages change when they are edited, not on a schedule, so no change
      // frequency is claimed; lastmod is each page's own last commit.
      changefreq: '' as never,
    }),
    seoPlugin({
      hostname: ORIGIN,
      // Self-referencing canonical: origin + base + the path the site serves.
      // The 404 page is not a page to index, so it gets none.
      canonical: (page) => (page.path === '/404.html' ? null : `${ORIGIN}${BASE.replace(/\/$/, '')}${page.path}`),
      // Pages without a cover image share one card. Absolute, because the
      // plugin copies this value into og:image as it is.
      fallBackImage: `${SITE}og-image.png`,
      // A page without a description keeps the site description. The plugin's
      // own fallback cuts the first 180 characters of the page, which reads
      // badly on pages generated from code, and those pages cannot be edited
      // here.
      autoDescription: false,
      // The pages document a standard, so none of them is an article.
      isArticle: () => false,
      ogp: (ogp, page) => {
        const image = ogp['og:image']
        const title = page.frontmatter.home ? HOME_TITLE : ogp['og:title']
        const description = ogp['og:description'] || SITE_DESCRIPTION
        return {
          ...ogp,
          'og:title': title,
          'og:description': description,
          ...(image
            ? {
                'og:image:width': '1200',
                'og:image:height': '630',
                'og:image:alt': 'FLUX: declare the universe, prove the rule, ship the contract that was proven.',
                'twitter:card': 'summary_large_image',
                'twitter:title': title,
                'twitter:description': description,
                'twitter:image': image,
              }
            : {}),
        }
      },
      jsonLd: (jsonLd, page) => (page.frontmatter.home ? { ...jsonLd, name: HOME_TITLE } : jsonLd),
    }),
    markdownChartPlugin({ mermaid: true }),
  ],
})
