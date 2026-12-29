// Tela do personagem (#/perfil)
// Emblema do trevo (a mesma arte do bot)
const cloverArt = (n, cls) => `<img class="${cls}" src="/img/trevos/${n}.png" alt="">`;

// Ícone desenhado do perfil (site/img/perfil)
const perfilIcon = (id, cls = '') => `<img class="${cls}" src="/img/perfil/${id}.png" alt="">`;

// Brasão de nível
const levelBadge = level => `<div class="level-badge" title="Nível ${level}">
  <svg viewBox="0 0 100 108" aria-hidden="true"><path d="M50 3 95 16v42c0 25-19 40-45 47C24 98 5 83 5 58V16Z" fill="#b92330" stroke="#08060a" stroke-width="6"/><path d="M50 11 87 22v35c0 20-14 33-37 40-23-7-37-20-37-40V22Z" fill="none" stroke="#c6a15b" stroke-width="3.5"/></svg>
  <span><small>NÍVEL</small><b>${level}</b></span></div>`;

// Espaços de roupa (à esquerda do retrato); os outros (arma e acessório) ficam à direita
const ROUPAS = ['camisa', 'calca', 'calcado'];
const gearSlot = ({ slot, label, item }) => `
  <div class="slot${item ? ` rar-${item.rarity}` : ' empty'}" tabindex="0">
    <span class="box${item?.image ? ' art' : ''}">${item ? (item.image ? `<img src="${esc(item.image)}" alt="">` : emojiImg(item.emoji)) : perfilIcon(`slot_${slot}`)}</span>
    <small>${esc(label)}</small>
    <b>${item ? esc(item.name) : 'Vazio'}</b>
    <span class="tip" role="tooltip"><strong>${esc(item ? item.name : label)}</strong>${item
      ? `<em>${esc(item.rarityName)}</em>${esc(item.description)}`
      : 'Nada equipado. Use /equipar no Discord.'}</span>
  </div>`;

async function pagePerfil() {
  if (!me?.user) { $app.innerHTML = needLogin('a sua ficha'); return; }
  const inv = await api('/api/inventario');
  const p = me;
  const gear = inv.equipment;
  const c = p.character ?? {};
  const name = c.name ?? p.user.username;
  const portrait = c.portrait ?? p.user.avatar;
  const xpPct = p.xpToNext ? Math.min(100, (p.xp / p.xpToNext) * 100) : 100;
  const gain = p.grimoire && p.lineage?.affinity.find(g => g.id === p.grimoire.id)?.gain;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const role = p.squad && ({ capitao: 'Capitão', vice: 'Vice-Capitão' }[p.squad.role] ?? 'Integrante');
  const vital = (cls, icon, label, value) => `<div class="vital ${cls}">${perfilIcon(icon)}<b>${value}</b><small>${label}</small></div>`;

  const group = (id, title, points) => `
    <section class="panel attr-panel ${id}">
      <header><h2>${title}</h2>${points ? `<span class="free">${plural(points, 'ponto livre', 'pontos livres')}</span>` : ''}</header>
      ${p.attrs.filter(a => a.group === id).map(a => {
        const total = a.value + a.bonus;
        const width = n => (n / Math.max(p.attributeCap, total)) * 100; // o bônus continua visível acima do limite
        return `<div class="attr">
          ${perfilIcon(a.id)}
          <div>
            <div class="name"><span>${esc(a.name)}</span>${a.bonus ? `<small title="Bônus da linhagem e do traço">${a.value} base <em>+${a.bonus}</em></small>` : ''}</div>
            <div class="stroke" title="${total} de ${p.attributeCap}"><i style="width:${width(a.value)}%"></i><i class="bonus" style="width:${width(a.bonus)}%"></i></div>
          </div>
          <b>${total}</b>
        </div>`;
      }).join('')}
    </section>`;

  $app.innerHTML = `
    ${!c.name ? `<div class="notice">Você ainda não criou a ficha do personagem. Use <code>/ficha</code> no Discord para dar nome, idade
      e aparência a ele; por enquanto aparecem o seu nome e o seu avatar do Discord.</div>` : ''}

    <header class="frame sheet-head">
      ${levelBadge(p.level)}
      <div class="who">
        <div class="kicker">Ficha do cavaleiro mágico</div>
        <h1>${esc(name)}</h1>
        <div class="sub">
          ${p.squad ? `<span class="tag">${esc(p.squad.name)} · ${role}</span>` : ''}
        </div>
        <div class="xp">
          <div class="xp-top"><span>Experiência</span><b>${p.xpToNext ? `${p.xp.toLocaleString('pt-BR')} / ${p.xpToNext.toLocaleString('pt-BR')} XP` : 'Nível máximo'}</b></div>
          <div class="meter" role="progressbar" aria-valuenow="${Math.round(xpPct)}" aria-valuemin="0" aria-valuemax="100"><span style="width:${xpPct}%"></span></div>
        </div>
      </div>
      ${p.grimoire?.clovers ? `<div class="trevo" title="As folhas do trevo fortalecem as magias do grimório">${cloverArt(p.grimoire.clovers, '')}<small>Trevo de ${p.grimoire.clovers} folhas</small></div>` : ''}
    </header>

    <div class="sheet-body">
      <div class="sheet-left">
        <div class="panel doll">
          <div class="doll-col">${gear.filter(e => ROUPAS.includes(e.slot)).map(gearSlot).join('')}</div>
          <div class="portrait">${portrait ? `<img src="${esc(portrait)}" alt="Aparência de ${esc(name)}">` : emptyArt('retrato', '')}</div>
          <div class="doll-col">${gear.filter(e => !ROUPAS.includes(e.slot)).map(gearSlot).join('')}</div>
        </div>
        <div class="vitals">
          ${vital('hp', 'vida', 'Vida', p.stats.hp)}
          ${vital('mana', 'mana', 'Mana', p.stats.mana)}
          ${vital('energy', 'energia', 'Energia', p.stats.energy)}
          ${vital('speed', 'velocidade', 'Velocidade', p.stats.speed)}
        </div>
      </div>
      <div>
        <div class="attr-cols">
          ${group('fisico', 'Físicos', p.points)}
          ${p.antimagiaBonus == null ? group('magico', 'Mágicos', p.grimoire ? p.magicPoints : 0) : `
          <section class="panel attr-panel magico">
            <header><h2>Mágicos</h2></header>
            <p class="hint">Corrompidos pela Anti Magia: você não tem atributos mágicos. Em troca, já recebeu <b>+${plural(p.antimagiaBonus, 'ponto físico', 'pontos físicos')}</b>.</p>
          </section>`}
        </div>
        ${p.points || p.magicPoints ? `<p class="hint">${p.grimoire || p.points ? 'Distribua os pontos com <code>/distribuir</code> no Discord.' : ''}
          ${!p.grimoire && p.magicPoints ? `${plural(p.magicPoints, 'ponto mágico guardado', 'pontos mágicos guardados')} até a cerimônia do grimório.` : ''}</p>` : ''}
      </div>
    </div>

    <h2 class="section-title">Vínculos</h2>
    <div class="bonds">
      <div class="panel bond grim ${p.grimoire ? `rar-${p.grimoire.rarity}` : ''}">
        ${p.grimoire ? `
          <div class="art">${p.grimoire.cover ? `<img src="${esc(p.grimoire.cover)}" alt="">` : bookIcon(p.grimoire.rarity)}</div>
          <div class="text">
            <small>${ICONS.book} Grimório</small>
            <div class="gname">${esc(p.grimoire.name)}</div>
            <span class="tag rar-${p.grimoire.rarity}">${esc(p.grimoire.rarityName)}</span>
            <div class="bond-actions">
              <a class="btn small primary" href="#/arvore">Árvore de magias</a>
              ${p.skillPoints ? `<span class="free">${plural(p.skillPoints, 'ponto de habilidade', 'pontos de habilidade')}</span>` : ''}
            </div>
          </div>`
        : `${emptyArt('grimorio')}
           <div class="text"><small>${ICONS.book} Grimório</small><div class="gname">Sem grimório</div><p>Receba o seu na cerimônia, a partir do nível 3.</p></div>`}
      </div>
      <div class="panel bond lineage ${p.lineage ? `rar-${p.lineage.rarity}` : ''}">
        ${p.lineage ? `
          ${crest(p.lineage, 'art')}
          <div class="text">
            <small>${ICONS.crest} Linhagem</small>
            <div class="gname">${esc(p.lineage.name)}</div>
            <span class="tag rar-${p.lineage.rarity}">${esc(p.lineage.rarityName)}</span>
            ${gain ? `<span class="affinity-on">${ICONS.check} Magias do grimório +${gain}%</span>` : ''}
            <ul>${p.lineage.traits.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
          </div>`
        : `${emptyArt('linhagem')}
           <div class="text"><small>${ICONS.crest} Linhagem</small><div class="gname">Desconhecida</div><p>Use <code>/spinlinhagem</code> no Discord para sortear.</p></div>`}
      </div>
      <div class="panel bond trait-bond ${p.trait ? `rar-${p.trait.rarity}` : ''}">
        ${p.trait ? `
          ${p.trait.icon ? `<img class="art" src="${esc(p.trait.icon)}" alt="">` : emptyArt('traco')}
          <div class="text">
            <small>${ICONS.star} Traço</small>
            <div class="gname">${esc(p.trait.name)}</div>
            <span class="tag rar-${p.trait.rarity}">${esc(p.trait.rarityName)}</span>
            <ul>${p.trait.effects.map(e => `<li>${esc(e)}</li>`).join('')}</ul>
          </div>`
        : `${emptyArt('traco')}
           <div class="text"><small>${ICONS.star} Traço</small><div class="gname">Desconhecido</div><p>Use <code>/spintraco</code> no Discord para sortear.</p></div>`}
      </div>
      <div class="panel bond squad">
        ${p.squad?.emblem ? `<img class="art" src="${esc(p.squad.emblem)}" alt="">` : emptyArt('esquadrao')}
        <div class="text">
          <small>${ICONS.flag} Esquadrão</small>
          <div class="gname">${p.squad ? esc(p.squad.name) : 'Sem esquadrão'}</div>
          ${p.knight ? `<p><img src="/img/emojis/rank_${esc(p.knight.group)}.png" alt="" style="width:1.6em;height:1.6em;vertical-align:middle"> <b>${esc(p.knight.rank)}</b><br>⭐ ${p.knight.stars}${p.knight.next ? (n => (n > 0 ? ` · ${n === 1 ? 'falta 1' : `faltam ${n}`} para ${esc(p.knight.next.name)}` : ''))(p.knight.next.stars - p.knight.stars) : ''}</p>` : ''}
          ${p.squad ? `<span class="tag">${role}</span>` : p.knight ? '' : '<p>Quando você entrar em um esquadrão, ele aparece aqui.</p>'}
        </div>
      </div>
    </div>`;
}

// Desenhos para o que o personagem ainda não tem (retrato, grimório, linhagem, traço e esquadrão): linha dourada discreta
const EMPTY_ART = {
  retrato: '<path d="M32 9c-10 0-15 9-15 18 0 6 2 10 5 13-8 3-13 8-14 15h48c-1-7-6-12-14-15 3-3 5-7 5-13 0-9-5-18-15-18Z"/><path d="M22 27c6-1 13-4 16-9 2 4 4 7 6 8"/>',
  grimorio: '<path d="M16 10h30a3 3 0 0 1 3 3v41H19a5 5 0 0 1-5-5V12a2 2 0 0 1 2-2Z"/><path d="M14 49a5 5 0 0 1 5-5h30"/><path d="m32 19 6 8-6 8-6-8Z"/>',
  linhagem: '<path d="M32 7 52 14v17c0 13-8 21-20 26-12-5-20-13-20-26V14Z"/><path d="M26 25c0-4 3-6 6-6s6 2 6 6c0 5-6 5-6 11"/><path d="M32 43v1"/>',
  traco: '<path d="m32 6 7 19 19 7-19 7-7 19-7-19-19-7 19-7Z"/><path d="M29 29c0-2 1-3 3-3s3 1 3 3c0 2-3 2-3 5M32 38v.5"/>',
  esquadrao: '<path d="M14 10h36M18 10v44l14-10 14 10V10"/><path d="m32 19 3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z"/>',
};
const emptyArt = (kind, cls = 'art') => `<span class="${cls} empty-art"><svg viewBox="0 0 64 64" aria-hidden="true">${EMPTY_ART[kind]}</svg></span>`;

// Livro desenhado (quando o grimório não tem imagem de capa), na cor da raridade
const bookIcon = rarity => `
  <svg viewBox="0 0 70 86" aria-hidden="true" style="width:100%;height:100%">
    <rect x="3" y="3" width="62" height="78" rx="6" fill="var(--${rarity})" stroke="#0b090a" stroke-width="4"/>
    <rect x="3" y="3" width="14" height="78" rx="4" fill="rgba(23,18,28,.35)" stroke="#0b090a" stroke-width="4"/>
    <path d="M3 20h14M3 64h14" stroke="#d6ab4e" stroke-width="4"/>
    <circle cx="41" cy="42" r="15" fill="#2a1f2f" stroke="#0b090a" stroke-width="3"/>
    <g transform="translate(41 43) scale(.42)" fill="#d6ab4e" stroke="#0b090a" stroke-width="4">
      ${[0, 90, 180, 270].map(r => `<path transform="rotate(${r})" d="M0,-3 C-7,-9 -17,-13 -13,-23 C-10,-29 -2,-27 0,-21 C2,-27 10,-29 13,-23 C17,-13 7,-9 0,-3Z"/>`).join('')}
    </g>
  </svg>`;
