# Extractable components

Discovery only; no components uploaded and no remote draft modified.

## AppLayout
- Source: `frontend/src/components/layout/app-layout.tsx`
- Category: layout
- Description: Public/auth/app navigation and mobile shell
- Extractable props: active route, authenticated state
- Hardcoded: real logo, labels, icons and token-driven styling; preserve the scanXlab identity.

## ScreenerLayout
- Source: `frontend/src/app/screener/layout.tsx`
- Category: layout
- Description: Scanner tabs and export affordance
- Extractable props: active tab, export availability
- Hardcoded: real logo, labels, icons and token-driven styling; preserve the scanXlab identity.

## UserMenu
- Source: `frontend/src/components/layout/UserMenu.tsx`
- Category: layout
- Description: Profile/auth menu
- Extractable props: authenticated state, user name
- Hardcoded: real logo, labels, icons and token-driven styling; preserve the scanXlab identity.

## HeroPreview
- Source: `frontend/src/components/landing/HeroPreview.tsx`
- Category: basic
- Description: Illustrative market workspace
- Extractable props: none; keep sample-data label
- Hardcoded: real logo, labels, icons and token-driven styling; preserve the scanXlab identity.

## Button
- Source: `frontend/src/components/ui/button.tsx`
- Category: basic
- Description: Semantic buttons
- Extractable props: href, disabled state
- Hardcoded: real logo, labels, icons and token-driven styling; preserve the scanXlab identity.

## LightBeamButton
- Source: `frontend/src/components/ui/light-beam-button.tsx`
- Category: basic
- Description: Primary CTA
- Extractable props: href
- Hardcoded: real logo, labels, icons and token-driven styling; preserve the scanXlab identity.

## AnnouncementBanner
- Source: `frontend/src/components/landing/AnnouncementBanner.tsx`
- Category: layout
- Description: Public announcement
- Extractable props: visibility
- Hardcoded: real logo, labels, icons and token-driven styling; preserve the scanXlab identity.
