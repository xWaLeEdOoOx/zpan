import { expect, type Page, test } from '@playwright/test'
import { ADMIN_EMAIL, ADMIN_PASSWORD } from './helpers'

// ---------------------------------------------------------------------------
// Locale rendering in the real interface. The Playwright webServer boots the app
// itself (vite + the node server + a temporary SQLite database), so locale
// checks and the preview screenshots CONTRIBUTING asks for need no deployment.
// Screenshots are written to test-results/.
// ---------------------------------------------------------------------------

type Locale = {
  code: string
  label: string
  signIn: string
  signInWithEmail: string
  // #802 rebuilt the auth pages: the card heading is auth.signInTitle with the
  // site name interpolated, and auth.defaultTagline replaced the old subtitle.
  signInTitle: string
  tagline: string
  emailOrUsername: string
  filesNav: string
  settingsNav: string
  languageLabel: string
}

const LOCALES: Locale[] = [
  {
    code: 'en',
    label: 'English',
    signIn: 'Sign In',
    signInWithEmail: 'Sign in with email',
    signInTitle: 'Sign in to ZPan',
    tagline: 'Your files and shares, on your own storage',
    emailOrUsername: 'Email or Username',
    filesNav: 'My Files',
    settingsNav: 'Settings',
    languageLabel: 'Language',
  },
  {
    code: 'zh',
    label: '中文',
    signIn: '登录',
    signInWithEmail: '使用邮箱登录',
    signInTitle: '登录 ZPan',
    tagline: '你的文件与分享，存放在你自己的存储上',
    emailOrUsername: '邮箱或用户名',
    filesNav: '我的文件',
    settingsNav: '设置',
    languageLabel: '语言',
  },
  {
    code: 'ar',
    label: 'العربية',
    signIn: 'تسجيل الدخول',
    signInWithEmail: 'تسجيل الدخول بالبريد الإلكتروني',
    signInTitle: 'تسجيل الدخول إلى ZPan',
    tagline: 'ملفاتك ومشاركاتك على تخزينك الخاص',
    emailOrUsername: 'البريد الإلكتروني أو اسم المستخدم',
    filesNav: 'ملفاتي',
    settingsNav: 'الإعدادات',
    languageLabel: 'اللغة',
  },
]

const ARABIC = LOCALES[2]

const sidebar = (page: Page) => page.locator('[data-slot="sidebar"]')

function persistLocale(page: Page, code: string) {
  // i18next-browser-languagedetector reads i18nextLng before the app boots.
  return page.addInitScript((lng) => window.localStorage.setItem('i18nextLng', lng), code)
}

async function expandSignInForm(page: Page, locale: Locale) {
  const identityInput = page.locator('#identity')
  if (await identityInput.isVisible().catch(() => false)) return
  await page.getByRole('button', { name: locale.signInWithEmail }).click()
  await expect(identityInput).toBeVisible()
}

async function signInInLocale(page: Page, locale: Locale) {
  await persistLocale(page, locale.code)
  await page.goto('/sign-in')

  await expandSignInForm(page, locale)
  await page.locator('#identity').fill(ADMIN_EMAIL)
  await page.locator('#password').fill(ADMIN_PASSWORD)
  const responsePromise = page.waitForResponse((response) => response.url().includes('/api/auth/sign-in'))
  await page.getByRole('button', { name: locale.signIn }).click()
  expect((await responsePromise).status()).toBe(200)
  await expect(page).toHaveURL(/files/, { timeout: 10_000 })
}

test.describe('Locale rendering', () => {
  for (const locale of LOCALES) {
    test(`sign-in page renders in ${locale.code} @desktop`, async ({ page }) => {
      await persistLocale(page, locale.code)
      await page.goto('/sign-in')

      // #802 rebuilt the auth card: the heading carries the site name and the
      // tagline replaced the old subtitle.
      await expect(page.getByRole('heading', { level: 1, name: locale.signInTitle })).toBeVisible()
      await expect(page.getByText(locale.tagline)).toBeVisible()
      // #667 puts the language and theme controls in a banner on every auth page,
      // so the active language is readable before a visitor authenticates.
      await expect(page.getByRole('button', { name: `${locale.languageLabel}: ${locale.label}` })).toBeVisible()
      await expandSignInForm(page, locale)
      await expect(page.getByLabel(locale.emailOrUsername)).toBeVisible()

      await page.screenshot({ path: `test-results/locale-sign-in-${locale.code}.png`, fullPage: true })
    })

    test(`sidebar and language menu render in ${locale.code} @desktop`, async ({ page }) => {
      await signInInLocale(page, locale)

      await expect(sidebar(page).getByText(locale.filesNav, { exact: true })).toBeVisible()
      await sidebar(page).screenshot({ path: `test-results/locale-sidebar-${locale.code}.png` })

      // The workspace switcher is named "E2E Admin's Space", so the account menu
      // trigger needs an exact match.
      await page.getByRole('button', { name: 'EA E2E Admin', exact: true }).click()
      await expect(page.getByRole('menuitem', { name: locale.settingsNav })).toBeVisible()
      await page.getByRole('menuitem', { name: locale.languageLabel }).hover()
      for (const other of LOCALES) {
        await expect(page.getByRole('menuitemradio', { name: other.label })).toBeVisible()
      }
      await expect(page.getByRole('menuitemradio', { name: locale.label })).toBeChecked()
      await page.screenshot({ path: `test-results/locale-account-menu-${locale.code}.png` })
    })
  }

  test('the sign-in language menu lists every language and keeps Arabic after a reload @desktop', async ({ page }) => {
    await page.goto('/sign-in')

    const trigger = page.getByRole('button', { name: 'Language' })
    await expect(trigger).toContainText('English')

    await trigger.click()
    for (const locale of LOCALES) {
      await expect(page.getByRole('menuitemradio', { name: locale.label })).toBeVisible()
    }
    await expect(page.getByRole('menuitemradio', { name: 'English' })).toBeChecked()

    await page.getByRole('menuitemradio', { name: ARABIC.label }).click()

    // The page re-renders in Arabic at once, so the button's own label is Arabic
    // and the trigger has to be found by its new accessible name.
    await expect(page.getByText(ARABIC.tagline)).toBeVisible()
    const arabicTrigger = page.getByRole('button', { name: ARABIC.label })
    await expect(arabicTrigger).toContainText(ARABIC.label)

    // The language detector caches the choice in localStorage, so it survives a reload.
    await page.reload()
    await expect(page.getByText(ARABIC.tagline)).toBeVisible()
    await expect(arabicTrigger).toContainText(ARABIC.label)
    expect(await page.evaluate(() => window.localStorage.getItem('i18nextLng'))).toBe('ar')

    await page.screenshot({ path: 'test-results/locale-sign-in-language-ar.png', fullPage: true })
  })

  test('the Arabic locale is complete across the admin console @desktop', async ({ page }) => {
    await signInInLocale(page, ARABIC)

    // ar.json covers every key, so the admin surfaces render Arabic too.
    await expect(sidebar(page).getByText('ملفاتي', { exact: true })).toBeVisible()
    await expect(sidebar(page).getByText('استُخدم 0 B من 1.0 GB')).toBeVisible()
    await expect(sidebar(page).getByText('التخزين', { exact: true })).toBeVisible()

    await page.goto('/admin')
    await expect(page.locator('header').getByText('لوحة الإدارة')).toBeVisible()
    await page.goto('/admin/downloaders')
    await expect(page.getByText('المنزّلات', { exact: true }).first()).toBeVisible()
    await page.screenshot({ path: 'test-results/locale-admin-downloaders-ar.png' })

    // The analytics copy came from PR #595 (132 admin.analytics.* keys added to
    // en.json), so it is the newest Arabic batch. Section titles render even
    // when the section is locked by entitlements, and the upgrade hint proves
    // the gated copy is Arabic too.
    await page.goto('/admin/analytics')
    await expect(page.getByText('إحصاءات الموقع', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('المستخدمون والنمو', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('فتح الإحصاءات المتقدّمة', { exact: true }).first()).toBeVisible()
    await page.screenshot({ path: 'test-results/locale-admin-analytics-ar.png' })

    // Terminology pass (style guide: agent-notes/arabic-terminology.md): the swept
    // terms must be what the real admin screens render, not just what ar.json says.
    // bucket = حاوية التخزين (never الدلو), quota = الحصة التخزينية in full,
    // OAuth client = المستخدم (never العميل, which reads as *customer*).
    await page.goto('/admin/storages')
    await expect(page.getByText('حاوية التخزين', { exact: true }).first()).toBeVisible()
    await page.screenshot({ path: 'test-results/locale-admin-storages-ar.png' })

    await page.goto('/admin/users')
    await expect(page.getByText('الحصة التخزينية', { exact: true }).first()).toBeVisible()

    await page.goto('/admin/settings/oauth')
    // The providers table renders its Client ID head only once a provider exists,
    // so the registered-applications description is the term that proves the sweep
    // is live on a fresh E2E database (client = المستخدم, never العميل).
    await expect(page.getByText('مستخدمو OAuth مسجَّلون ديناميكيًا على هذه النسخة من ZPan')).toBeVisible()
    await page.screenshot({ path: 'test-results/locale-admin-terminology-ar.png' })
  })
})
