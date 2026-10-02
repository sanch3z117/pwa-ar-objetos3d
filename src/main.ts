import './style.css'
import { abrirBaseDeDatos, marcarModeloVisto, alternarFavorito, obtenerFavoritos } from './datos/db.ts'

// Los ocho patrones del catálogo, en el orden de las tarjetas.
const MODELO_IDS = [
  'capas',
  'mvc',
  'arbol-binario',
  'cliente-servidor',
  'cliente-cache-servidor',
  'microservicios',
  'pub-sub',
  'repositorio',
]

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => console.log('SW registrado:', reg.scope))
      .catch((err) => console.error('Error al registrar SW:', err))
  })
}

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <header class="site-header">
    <a class="brand" href="#inicio" aria-label="Atlas 3D, inicio">
      <img src="/iconos/atlas-192.png" alt="" width="42" height="42">
      <span>Atlas <strong>3D</strong></span>
    </a>
    <nav class="main-nav" aria-label="Navegación principal">
      <a class="active" href="#inicio">Inicio</a>
      <a href="#catalogo">Catálogo</a>
      <a href="#sobre-atlas">Sobre el atlas</a>
    </nav>
    <span class="status"><i></i> Exploración 3D</span>
  </header>

  <main id="inicio">
    <section class="hero-section" aria-labelledby="hero-title">
      <div class="hero-copy">
        <p class="eyebrow">MAPA DE SISTEMAS · EDICIÓN 01</p>
        <h1 id="hero-title">Arquitecturas que<br><em>dan forma</em> al software.</h1>
        <p class="hero-description">Un atlas visual para entender cómo se organizan, conectan y evolucionan los sistemas de software.</p>
        <div class="hero-actions">
          <a class="primary-button" href="#catalogo">Explorar catálogo <span>↗</span></a>
          <span class="hero-note">08 arquitecturas<br>fundamentales</span>
        </div>
      </div>
      <div class="hero-visual" aria-label="Representación visual de una arquitectura conectada">
        <div class="orbit orbit-one"></div>
        <div class="orbit orbit-two"></div>
        <div class="cube cube-back"></div>
        <div class="cube cube-front"><span></span><span></span><span></span></div>
        <div class="node node-one"></div>
        <div class="node node-two"></div>
        <div class="node node-three"></div>
        <p class="visual-label label-top">ESTRUCTURA</p>
        <p class="visual-label label-bottom">CONEXIÓN · FLUJO · ESCALA</p>
      </div>
    </section>

    <section class="catalog-section" id="catalogo" aria-labelledby="catalog-title">
      <div class="section-heading">
        <div>
          <p class="eyebrow">EL CATÁLOGO</p>
          <h2 id="catalog-title">Ocho formas de<br><em>pensar un sistema.</em></h2>
        </div>
        <p class="section-intro">Cada arquitectura responde a una manera distinta de separar responsabilidades, coordinar componentes y hacer crecer una idea.</p>
      </div>
      <div class="pattern-grid">
        <article class="pattern-card featured"><span class="card-number">01</span><h3>Arquitectura<br>en Capas</h3><p>Orden vertical · Dependencias claras</p><span class="card-arrow">↗</span></article>
        <article class="pattern-card"><span class="card-number">02</span><h3>MVC</h3><p>Modelo · Vista · Controlador</p><span class="card-arrow">↗</span></article>
        <article class="pattern-card"><span class="card-number">03</span><h3>Árbol<br>Binario</h3><p>Jerarquía · Búsqueda · Recursión</p><span class="card-arrow">↗</span></article>
        <article class="pattern-card"><span class="card-number">04</span><h3>Cliente-<br>Servidor</h3><p>Solicitud · Respuesta · Red</p><span class="card-arrow">↗</span></article>
        <article class="pattern-card"><span class="card-number">05</span><h3>Cliente-<br>Caché-Servidor</h3><p>Velocidad · Memoria · Disponibilidad</p><span class="card-arrow">↗</span></article>
        <article class="pattern-card"><span class="card-number">06</span><h3>Micro-<br>servicios</h3><p>Autonomía · Escala · Resiliencia</p><span class="card-arrow">↗</span></article>
        <article class="pattern-card"><span class="card-number">07</span><h3>Publicador-<br>Suscriptor</h3><p>Eventos · Mensajes · Desacople</p><span class="card-arrow">↗</span></article>
        <article class="pattern-card"><span class="card-number">08</span><h3>Repositorio</h3><p>Datos · Acceso · Persistencia</p><span class="card-arrow">↗</span></article>
      </div>
    </section>

    <section class="atlas-footer" id="sobre-atlas">
      <span>ATLAS 3D / ARQUITECTURA DE SOFTWARE</span>
      <span>REALIDAD AUMENTADA · PRÓXIMAMENTE</span>
    </section>
  </main>
`

// Sesión 33 — el progreso del usuario vive en IndexedDB (src/datos/db.ts).
async function conectarProgreso() {
  const db = await abrirBaseDeDatos()
  const favoritos = new Set((await obtenerFavoritos(db)).map((registro) => registro.modeloId))
  const tarjetas = document.querySelectorAll<HTMLElement>('.pattern-card')

  tarjetas.forEach((tarjeta, indice) => {
    const modeloId = MODELO_IDS[indice]

    const estrella = document.createElement('button')
    estrella.type = 'button'
    estrella.className = 'card-fav' + (favoritos.has(modeloId) ? ' activo' : '')
    estrella.title = 'Marcar como favorito'
    estrella.textContent = '★'
    estrella.addEventListener('click', async (evento) => {
      evento.stopPropagation()
      const esFavorito = await alternarFavorito(db, modeloId)
      estrella.classList.toggle('activo', esFavorito)
    })
    tarjeta.append(estrella)

    tarjeta.addEventListener('click', () => {
      marcarModeloVisto(db, modeloId).catch((error) => console.error('Error al guardar el progreso:', error))
    })
  })
}

conectarProgreso().catch((error) => console.error('Error al cargar el progreso:', error))
