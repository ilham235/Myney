import { INTRO_CONFIG } from './intro.config.ts';

function coinGroupSvg(id: string): string {
  const { coinBody, coinRim, coinShine } = INTRO_CONFIG.colors;
  return `<g class="intro-coin" data-intro-coin="${id}">
    <circle cx="100" cy="76" r="12.5" fill="${coinBody}" stroke="${coinRim}" stroke-width="1.8" />
    <circle cx="100" cy="76" r="8.2" fill="none" stroke="${coinRim}" stroke-width="1.4" opacity="0.9" />
    <path d="M94 70.5 A7.8 7.8 0 0 1 104 68.5" fill="none" stroke="${coinShine}" stroke-width="2.1" stroke-linecap="round" />
  </g>`;
}

/**
 * Menghasilkan markup DOM berlapis untuk intro "Dompet yang Tumbuh".
 * Desain ikon dompet+daun mempertahankan bentuk persis myney_icon_fg.png,
 * dipecah menjadi lapisan SVG terpisah agar dapat dianimasikan via WAAPI.
 */
export function buildIntroMarkup(options?: { preview?: boolean }): string {
  const c = INTRO_CONFIG.colors;
  const letters = Array.from(INTRO_CONFIG.brandName)
    .map(
      (ch, idx) =>
        `<span class="intro-letter" data-intro-letter="${idx}">${ch}</span>`
    )
    .join('');

  return `
    <div class="intro-stage${options?.preview ? ' is-preview' : ''}" data-intro-stage style="--intro-bg:${c.background}">
      <div class="intro-center">
        <div class="intro-logo-wrap" data-intro-logo>
          <svg
            class="intro-svg"
            viewBox="0 0 200 200"
            width="200"
            height="200"
            aria-hidden="true"
            focusable="false"
          >
            <defs>
              <clipPath id="intro-pocket-clip">
                <rect x="0" y="-180" width="200" height="276" />
              </clipPath>
              <clipPath id="intro-wallet-sheen-clip">
                <rect x="24" y="64" width="154" height="110" rx="24" />
              </clipPath>
              <linearGradient id="intro-sheen-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
                <stop offset="50%" stop-color="#ffffff" stop-opacity="0.58" />
                <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
              </linearGradient>
            </defs>

            <!-- Riak tipis saat koin masuk ke dompet -->
            <g class="intro-ripples">
              <circle class="intro-ripple" data-intro-ripple="0" cx="100" cy="116" r="58" fill="none" stroke="${c.rippleStroke}" stroke-width="2.2" />
              <circle class="intro-ripple" data-intro-ripple="1" cx="100" cy="116" r="58" fill="none" stroke="${c.rippleStroke}" stroke-width="2.2" />
              <circle class="intro-ripple" data-intro-ripple="2" cx="100" cy="116" r="58" fill="none" stroke="${c.rippleStroke}" stroke-width="2.2" />
            </g>

            <!-- Lapisan 1: Bibir atas / bagian belakang dompet -->
            <g class="intro-wallet-squash" data-intro-wallet>
              <!-- Bayangan lembut di bawah badan dompet -->
              <rect x="30" y="90" width="136" height="84" rx="24" fill="${c.walletShadow}" />

              <g class="intro-wallet-back">
                <!-- Punggung atas dompet -->
                <path
                  d="M26 96 L26 80 Q26 66 42 66 L146 66 Q162 66 162 80 L162 96 Z"
                  fill="${c.walletFill}"
                />
                <!-- Celah kantong hijau tua di bawah lipatan atas -->
                <path
                  d="M37 87 L37 81 Q37 74 45 74 L149 74 Q155 74 155 82 L155 92 Z"
                  fill="${c.background}"
                />
              </g>

              <!-- Lapisan 2: Daun lambang pertumbuhan -->
              <g class="intro-leaf" data-intro-leaf>
                <!-- Halo pemisah hijau tua agar tepi daun tetap kontras bersih dengan dompet -->
                <path
                  d="M100 22 C121 36 129 56 125 76 C122 89 112 99 100 106 C88 99 78 89 75 76 C71 56 79 36 100 22 Z"
                  fill="${c.background}"
                  stroke="${c.background}"
                  stroke-width="11"
                  stroke-linejoin="round"
                />
                <path
                  d="M100 23 C121 37 129 56 125 76 C122 89 112 98 100 105 C88 98 78 89 75 76 C71 56 79 37 100 23 Z"
                  fill="${c.leafFill}"
                />
                <!-- Tulang & urat daun -->
                <path
                  d="M100 44 L100 105 M100 61 L88 49 M100 61 L112 49 M100 77 L87 64 M100 77 L113 64"
                  fill="none"
                  stroke="${c.leafVein}"
                  stroke-width="4.4"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </g>

              <!-- Lapisan 3: Tiga koin yang masuk ke mulut dompet (di depan daun, lalu masuk ke belakang badan depan) -->
              <g class="intro-coins-layer" clip-path="url(#intro-pocket-clip)">
                ${coinGroupSvg('coin-1')}
                ${coinGroupSvg('coin-2')}
                ${coinGroupSvg('coin-3')}
              </g>

              <!-- Lapisan 4: Badan depan dompet & garis aksen kartu -->
              <g class="intro-wallet-front">
                <path
                  d="M26 79 Q26 84 37 84 L79 84 C84 95 92 103 100 108 C108 103 116 95 121 84 L148 84 Q166 84 166 102 L166 150 Q166 170 146 170 L46 170 Q26 170 26 150 Z"
                  fill="${c.walletFill}"
                />
                <rect x="44" y="128" width="60" height="7" rx="3.5" fill="${c.walletCardLine}" />
              </g>

              <!-- Lapisan 5: Gesper / kancing dompet + titik kancing -->
              <g class="intro-wallet-clasp" data-intro-clasp>
                <path
                  d="M142 112 L163 112 Q175 112 175 123 L175 139 Q175 150 163 150 L142 150 A19 19 0 0 1 142 112 Z"
                  fill="${c.background}"
                  stroke="${c.background}"
                  stroke-width="9"
                  stroke-linejoin="round"
                />
                <path
                  d="M142 112 L163 112 Q175 112 175 123 L175 139 Q175 150 163 150 L142 150 A19 19 0 0 1 142 112 Z"
                  fill="${c.walletFill}"
                />
                <circle cx="143" cy="131" r="6.4" fill="${c.claspDot}" />
              </g>

              <!-- Kilau satu kali saat gesper menutup -->
              <g clip-path="url(#intro-wallet-sheen-clip)">
                <g class="intro-sheen" data-intro-sheen>
                  <rect
                    x="-40"
                    y="40"
                    width="44"
                    height="164"
                    transform="rotate(24 100 116)"
                    fill="url(#intro-sheen-grad)"
                  />
                </g>
              </g>
            </g>
          </svg>
        </div>

        <div class="intro-copy" data-intro-copy>
          <div class="intro-wordmark" aria-label="${INTRO_CONFIG.brandName}">${letters}</div>
          <div class="intro-tagline" data-intro-tagline>${INTRO_CONFIG.tagline}</div>
        </div>
      </div>

      <!-- Lingkaran hijau muda yang mengembang dari pusat dompet untuk transisi reveal -->
      <div class="intro-reveal-circle" data-intro-reveal-circle aria-hidden="true"></div>
    </div>
  `;
}
