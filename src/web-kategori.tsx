// Ikon dan warna kategori (docs/17-spec-categories.md). Ikon digambar di sini supaya tidak ada berkas
// dari luar (CSP). Garisnya 24 x 24, sama dengan ikon menu di web.tsx.

export const CATEGORY_ICONS = {
  food: { label: 'Food', svg: <path d="M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M16 3c-1.7 0-3 2-3 5s1 4 3 4v9" /> },
  coffee: { label: 'Coffee', svg: <path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 11h1.5a2.5 2.5 0 0 1 0 5H16M8 3v3M12 3v3" /> },
  groceries: { label: 'Groceries', svg: <path d="M3 9h18l-2 10H5zM8 9l3-5M16 9l-3-5" /> },
  transport: {
    label: 'Transport',
    svg: (
      <>
        <rect x="5" y="3" width="14" height="14" rx="2" />
        <path d="M5 11h14M8 17v3M16 17v3" />
      </>
    ),
  },
  fuel: { label: 'Fuel', svg: <path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M4 21h12M5 10h10M15 8l3 3v6a1.5 1.5 0 0 0 3 0V9l-3-3" /> },
  shopping: { label: 'Shopping', svg: <path d="M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2" /> },
  bills: { label: 'Bills', svg: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" /> },
  home: { label: 'Home', svg: <path d="M4 11l8-7 8 7M6 10v10h12V10" /> },
  health: { label: 'Health', svg: <path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" /> },
  fun: { label: 'Entertainment', svg: <path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM14 7v10" /> },
  education: {
    label: 'Education',
    svg: <path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z" />,
  },
  phone: {
    label: 'Phone and internet',
    svg: (
      <>
        <rect x="7" y="3" width="10" height="18" rx="2" />
        <path d="M11 18h2" />
      </>
    ),
  },
  gift: {
    label: 'Gifts',
    svg: (
      <>
        <rect x="4" y="9" width="16" height="11" rx="1" />
        <path d="M3 9h18M12 9v11M12 9c-2-4-6-4-6-1.5S10 9 12 9zM12 9c2-4 6-4 6-1.5S14 9 12 9z" />
      </>
    ),
  },
  salary: {
    label: 'Salary',
    svg: (
      <>
        <rect x="3" y="6" width="18" height="12" rx="2" />
        <circle cx="12" cy="12" r="2.5" />
      </>
    ),
  },
  transfer: { label: 'Transfer', svg: <path d="M4 8h14l-3-3M20 16H6l3 3" /> },
  travel: {
    label: 'Travel',
    svg: (
      <>
        <rect x="4" y="7" width="16" height="13" rx="2" />
        <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M4 13h16" />
      </>
    ),
  },
  tag: {
    label: 'Other',
    svg: (
      <>
        <path d="M3 12V4h8l10 10-8 8z" />
        <circle cx="7.5" cy="8" r="1.2" />
      </>
    ),
  },
} as const

export type CategoryIcon = keyof typeof CATEGORY_ICONS
export const isCategoryIcon = (value: string): value is CategoryIcon => Object.hasOwn(CATEGORY_ICONS, value)

// Urutan tetap, nomor 1 sampai 7. Nilai warnanya ada di CSS (--k1 sampai --k7) supaya tema gelap punya langkahnya sendiri.
export const CATEGORY_COLORS = ['Blue', 'Teal', 'Yellow', 'Pink', 'Green', 'Violet', 'Red'] as const

// Kategori yang ikon atau warnanya belum dipilih: ikon label, warna dari nomor kategorinya (KT-02).
export function lookOf(c: { id: number | null; icon: string | null; color: number | null }) {
  if (c.id === null) return { icon: 'tag' as CategoryIcon, color: null }
  const icon = c.icon && isCategoryIcon(c.icon) ? c.icon : 'tag'
  const color = c.color && c.color >= 1 && c.color <= CATEGORY_COLORS.length ? c.color : ((c.id - 1) % CATEGORY_COLORS.length) + 1
  return { icon, color }
}

export function CategoryIconSvg(props: { name: CategoryIcon }) {
  return (
    <svg class="ikon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {CATEGORY_ICONS[props.name].svg}
    </svg>
  )
}

// Ikon tinta di atas warna kategori yang dipudarkan, dalam cincin warna penuh. Tanpa kategori: chip netral.
// Hiasan saja untuk pembaca layar, karena nama kategori selalu tertulis di sebelahnya (KT-21).
export function CategoryChip(props: { id: number | null; icon: string | null; color: number | null }) {
  const look = lookOf(props)
  return (
    <span class={look.color ? `chip k${look.color}` : 'chip'} aria-hidden="true">
      <CategoryIconSvg name={look.icon} />
    </span>
  )
}
