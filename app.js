
/* =========================================================
   1. INIZIALIZZAZIONE MAPPA LEAFLET (CONFIGURAZIONE ESATTA)
   ========================================================= */
const RUMO_CENTER = [46.4402, 11.0169];
const RUMO_BOUNDS = L.latLngBounds(
    [46.425, 10.975], // Sud-Ovest
    [46.475, 11.045]  // Nord-Est
);

const map = L.map('map', {
    center: RUMO_CENTER,
    zoom: 15,
    minZoom: 13,
    maxZoom: 21,
    maxBounds: RUMO_BOUNDS,
    maxBoundsViscosity: 1.0,
    zoomControl: false,
    doubleClickZoom: false
});

// Doppio click sulla mappa -> torna alla vista iniziale (zoom out)
map.on('dblclick', (e) => {
    if (typeof isAddingPointMode !== 'undefined' && isAddingPointMode) return;
    L.DomEvent.stop(e);
    map.flyTo(RUMO_CENTER, 15, { animate: true, duration: 0.5 });
});

// Controllo zoom in basso a destra
L.control.zoom({ position: 'bottomright' }).addTo(map);

// Layer cartografici (con overzoom fino a 21 dove il tile server si ferma prima)
const topografica = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    maxNativeZoom: 17,
    maxZoom: 21,
    attribution: '&copy; OpenStreetMap, SRTM | OpenTopoMap (CC-BY-SA)'
});

const standard = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxNativeZoom: 19,
    maxZoom: 21,
    attribution: '&copy; OpenStreetMap contributors'
});

const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxNativeZoom: 19,
    maxZoom: 21,
    attribution: 'Esri, Maxar, Earthstar Geographics'
}).addTo(map); // Satellite HD di default per il dettaglio sul verde

// Overlay opzionale con etichette stradali sopra il satellite
const etichetteStrade = L.tileLayer('https://{s}.basemaps.cartocdn.com/light_only_labels/{z}/{x}/{y}{r}.png', {
    maxNativeZoom: 20,
    maxZoom: 21,
    pane: 'overlayPane',
    attribution: '&copy; CARTO'
});

// Selettore nativo dei layer in alto a destra
L.control.layers(
    {
        'Satellite HD': satellite,
        'Topografica': topografica,
        'Standard': standard
    },
    {
        'Etichette strade': etichetteStrade
    },
    { position: 'topright' }
).addTo(map);

// LayerGroup per i marker numerati dei punti
const pointsLayer = L.layerGroup().addTo(map);

// Pane dedicato per etichette stradali sempre visibili sopra il satellite
map.createPane('labelsPane');
map.getPane('labelsPane').style.zIndex = 450;
map.getPane('labelsPane').style.pointerEvents = 'none';

const etichetteStradeVisible = L.tileLayer('https://{s}.basemaps.cartocdn.com/light_only_labels/{z}/{x}/{y}{r}.png', {
    pane: 'labelsPane',
    maxNativeZoom: 20,
    maxZoom: 21,
    attribution: '&copy; CARTO'
}).addTo(map);

// Layer strade/sentieri OpenStreetMap in sovrimpressione (opzionale)
const vieOsmOverlay = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    pane: 'overlayPane',
    opacity: 0.45,
    maxNativeZoom: 19,
    maxZoom: 21,
    attribution: '&copy; OpenStreetMap'
});

// Aggiorna il selettore layer includendo le etichette attive di default
if (typeof L !== 'undefined') {
    // Rimuove eventuali controlli layers precedenti se duplicati non è necessario, ma qui sostituiamo il riferimento
}

window.addEventListener('resize', () => map.invalidateSize());

/* =========================================================
   2. DATABASE TERRITORIALE CON PERSISTENZA LOCALSTORAGE
   ========================================================= */
const STORAGE_KEY = 'rumo_database_records_v3';
const LEGACY_STORAGE_KEY = 'rumo_database_records_v2';

const DEFAULT_RECORDS = [
    { id: 'rec-001', numero: '001', nome: 'Parco giochi corte superiore', tipologia: 'parco', frazione: 'Corte Superiore', semaforo: 'verde', note: '', lat: 46.4418, lng: 11.0185 },
    { id: 'rec-002', numero: '002', nome: 'Area verde Marcena', tipologia: 'parco', frazione: 'Marcena', semaforo: 'giallo', note: '', lat: 46.4395, lng: 11.0120 }
];

const FRAZIONE_STYLES = {
    'Marcena': 'bg-blue-50 text-blue-700 border-blue-200/80',
    'Lanza': 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    'Mocenigo': 'bg-violet-50 text-violet-700 border-violet-200/80',
    'Corte Inferiore': 'bg-amber-50 text-amber-800 border-amber-200/80',
    'Corte Superiore': 'bg-cyan-50 text-cyan-800 border-cyan-200/80',
    'Mione': 'bg-rose-50 text-rose-700 border-rose-200/80'
};

const SEMAFORO_LABELS = {
    verde: 'Verde',
    giallo: 'Giallo',
    rosso: 'Rosso'
};

const SEMAFORO_COLORS = {
    verde: '#10b981',
    giallo: '#f59e0b',
    rosso: '#ef4444'
};

const SEMAFORO_CYCLE = ['verde', 'giallo', 'rosso'];
const DEFAULT_TIPOLOGIE = [
    { value: 'parco', label: 'Parco' },
    { value: 'sentiero', label: 'Sentiero' },
    { value: 'marciapiede', label: 'Marciapiede' }
];
const TIPOLOGIE_STORAGE_KEY = 'rumo_custom_tipologie_v1';

function loadCustomTipologie() {
    try {
        const raw = localStorage.getItem(TIPOLOGIE_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed
            .map(t => ({
                value: String(t && t.value ? t.value : '').trim().toLowerCase(),
                label: String(t && t.label ? t.label : '').trim()
            }))
            .filter(t => t.value && t.label);
    } catch (err) {
        console.warn('Impossibile leggere tipologie personalizzate:', err);
        return [];
    }
}

let customTipologie = loadCustomTipologie();

function getAllTipologie() {
    const mapByVal = new Map();
    DEFAULT_TIPOLOGIE.forEach(t => mapByVal.set(t.value, t));
    customTipologie.forEach(t => {
        if (!mapByVal.has(t.value)) mapByVal.set(t.value, t);
    });
    return Array.from(mapByVal.values());
}

function saveCustomTipologie() {
    try {
        localStorage.setItem(TIPOLOGIE_STORAGE_KEY, JSON.stringify(customTipologie));
    } catch (err) {
        console.warn('Impossibile salvare tipologie personalizzate:', err);
    }
}

function inferTipologia(nome = '') {
    const lower = String(nome).toLowerCase();
    if (lower.includes('sentier') || lower.includes('forestal') || lower.includes('traccia')) return 'sentiero';
    if (lower.includes('marciapied') || lower.includes('via ') || lower.includes('strad')) return 'marciapiede';
    const customMatch = customTipologie.find(t => lower.includes(t.value));
    if (customMatch) return customMatch.value;
    return 'parco';
}

function normalizeRecord(rec, idx = 0) {
    const nome = rec && typeof rec.nome === 'string' && rec.nome.trim()
        ? rec.nome
        : `Elemento ${rec && rec.numero ? rec.numero : idx + 1}`;
    const rawTipologia = rec && typeof rec.tipologia === 'string' ? rec.tipologia.trim().toLowerCase() : '';
    const knownValues = new Set(getAllTipologie().map(t => t.value));
    return {
        id: rec && rec.id ? String(rec.id) : `rec-${Date.now()}-${idx}`,
        numero: rec && rec.numero ? String(rec.numero) : String(idx + 1).padStart(3, '0'),
        nome,
        tipologia: knownValues.has(rawTipologia) ? rawTipologia : inferTipologia(nome),
        frazione: rec && rec.frazione ? String(rec.frazione) : 'Marcena',
        semaforo: SEMAFORO_CYCLE.includes(rec && rec.semaforo) ? rec.semaforo : 'verde',
        note: rec && typeof rec.note === 'string' ? rec.note : '',
        lat: rec && typeof rec.lat === 'number' ? rec.lat : null,
        lng: rec && typeof rec.lng === 'number' ? rec.lng : null,
        googleCoords: rec && typeof rec.googleCoords === 'string' ? rec.googleCoords : '',
        gpxLink: rec && typeof rec.gpxLink === 'string' ? rec.gpxLink : '',
        photos: rec && Array.isArray(rec.photos) ? rec.photos : [],
        ultimoIntervento: rec && rec.ultimoIntervento ? String(rec.ultimoIntervento) : '',
        intervallo: rec && rec.intervallo > 0 ? Number(rec.intervallo) : 0,
        fattore: rec && rec.fattore ? String(rec.fattore) : '',
        gpxData: rec && rec.gpxData ? String(rec.gpxData) : '',
        gpxNome: rec && rec.gpxNome ? String(rec.gpxNome) : ''
    };
}

function loadRecords() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                return parsed.map((r, i) => {
                    const norm = normalizeRecord(r, i);
                    // Assicura che il punto 001 sia visibile sulla mappa se salvato senza coordinate
                    if (norm.numero === '001' && (typeof norm.lat !== 'number' || typeof norm.lng !== 'number')) {
                        norm.lat = 46.4418;
                        norm.lng = 11.0185;
                    }
                    return norm;
                });
            }
        }
    } catch (err) {
        console.warn('Impossibile leggere localStorage:', err);
    }
    return DEFAULT_RECORDS.map(normalizeRecord);
}

let records = loadRecords();
let saveTimer = null;

function saveRecords() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
        const indicator = document.getElementById('save-indicator');
        if (indicator) {
            indicator.classList.remove('hidden');
            indicator.classList.add('inline-flex');
            clearTimeout(saveTimer);
            saveTimer = setTimeout(() => {
                indicator.classList.add('hidden');
                indicator.classList.remove('inline-flex');
            }, 1800);
        }
    } catch (err) {
        console.warn('Impossibile salvare in localStorage:', err);
    }
}

function getNextNumero() {
    const maxNum = records.reduce((max, r) => {
        const parsed = parseInt(r.numero, 10);
        return Number.isFinite(parsed) && parsed > max ? parsed : max;
    }, 0);
    return String(maxNum + 1).padStart(3, '0');
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/* =========================================================
   3. RIFERIMENTI DOM
   ========================================================= */
const tableBody = document.getElementById('table-body');
const emptyState = document.getElementById('empty-state');
const recordCount = document.getElementById('record-count');
const searchInput = document.getElementById('search-input');
const tipologiaFilter = document.getElementById('tipologia-filter');
const frazioneFilter = document.getElementById('frazione-filter');

// Modale Sottocartella
const folderModal = document.getElementById('folder-modal');
const folderModalTitle = document.getElementById('folder-modal-title');
const folderModalPath = document.getElementById('folder-modal-path');
const folderFilesList = document.getElementById('folder-files-list');
const btnCopyPath = document.getElementById('btn-copy-path');

// Modale Nuovo Record
const newRecordModal = document.getElementById('new-record-modal');
const newRecordForm = document.getElementById('new-record-form');
const newNumeroInput = document.getElementById('new-numero');
const newNomeInput = document.getElementById('new-nome');
const newRecordTipologiaInput = document.getElementById('new-tipologia');
const newFrazioneInput = document.getElementById('new-frazione');
const newSemaforoInput = document.getElementById('new-semaforo');
const newNoteInput = document.getElementById('new-note');

// Modalità Nuovo Punto sulla mappa e Scheda Punto
const mapEl = document.getElementById('map');
const addingPointBanner = document.getElementById('adding-point-banner');
const btnCancelPointMode = document.getElementById('btn-cancel-point-mode');

const pointSheetModal = document.getElementById('point-sheet-modal');
const pointSheetForm = document.getElementById('point-sheet-form');
const pointSheetNumber = document.getElementById('point-sheet-number');
const pointSheetTitle = document.getElementById('point-sheet-title');
const pointSheetCoords = document.getElementById('point-sheet-coords');
const sheetNomeInput = document.getElementById('sheet-nome');
const sheetTipologiaInput = document.getElementById('sheet-tipologia');
const btnTipologiaMenu = document.getElementById('btn-tipologia-menu');
const tipologiaMenuPopover = document.getElementById('tipologia-menu-popover');
const btnAddTipologia = document.getElementById('btn-add-tipologia');
const addTipologiaBox = document.getElementById('add-tipologia-box');
const newTipologiaInput = document.getElementById('new-tipologia-input');
const btnSaveTipologia = document.getElementById('btn-save-tipologia');
const sheetFrazioneInput = document.getElementById('sheet-frazione');
const sheetSemaforoInput = document.getElementById('sheet-semaforo');
const sheetGoogleCoordsInput = document.getElementById('sheet-google-coords');
const sheetGoogleLink = document.getElementById('sheet-google-link');
const btnRepickCoords = document.getElementById('btn-repick-coords');
const sheetGpxLinkInput = document.getElementById('sheet-gpx-link');
const sheetGpxFileInput = document.getElementById('sheet-gpx-file');
const sheetGpxOpen = document.getElementById('sheet-gpx-open');
const sheetPhotosInput = document.getElementById('sheet-photos-input');
const sheetPhotosPreview = document.getElementById('sheet-photos-preview');
const sheetPhotosEmpty = document.getElementById('sheet-photos-empty');
const sheetNoteInput = document.getElementById('sheet-note');

let isAddingPointMode = false;
let repickingPointId = null;
let pendingCoords = null;
let editingPointId = null;
let currentSheetPhotos = [];
let pendingDeleteRecord = null;
let openRowMenuId = null;
const DELETE_PASSWORD = 'rumo';

// Modale password eliminazione
const deletePasswordModal = document.getElementById('delete-password-modal');
const deletePasswordForm = document.getElementById('delete-password-form');
const deletePasswordDesc = document.getElementById('delete-password-desc');
const deletePasswordInput = document.getElementById('delete-password-input');
const deletePasswordError = document.getElementById('delete-password-error');

function getFilteredRecords() {
    const selectedTipologia = tipologiaFilter ? tipologiaFilter.value.trim().toLowerCase() : 'all';
    const selectedFrazione = frazioneFilter.value;
    const query = searchInput.value.trim().toLowerCase();

    return records.filter(r => {
        const recordTipologia = (r.tipologia || inferTipologia(r.nome) || '').toString().trim().toLowerCase();
        const matchTipologia = selectedTipologia === 'all' || recordTipologia === selectedTipologia;
        if (!matchTipologia) return false;
        const matchFrazione = selectedFrazione === 'all' || r.frazione === selectedFrazione;
        if (!matchFrazione) return false;
        if (!query) return true;
        return (
            r.numero.toLowerCase().includes(query) ||
            r.nome.toLowerCase().includes(query) ||
            recordTipologia.includes(query) ||
            r.frazione.toLowerCase().includes(query) ||
            r.note.toLowerCase().includes(query)
        );
    });
}

function renderMapMarkers() {
    pointsLayer.clearLayers();
    records.forEach(record => {
        if (typeof record.lat !== 'number' || typeof record.lng !== 'number') return;

        const bgColor = SEMAFORO_COLORS[record.semaforo] || SEMAFORO_COLORS.verde;
        const icon = L.divIcon({
            className: '',
            html: `<div class="rumo-point-marker" style="width:32px;height:32px;background-color:${bgColor};">${escapeHtml(record.numero)}</div>`,
            iconSize: [32, 32],
            iconAnchor: [16, 16]
        });

        const marker = L.marker([record.lat, record.lng], { icon }).addTo(pointsLayer);
        marker.on('click', () => {
            openPointSheetForEdit(record);
        });
    });
}

function renderTable() {
    const filtered = getFilteredRecords();
    recordCount.textContent = `${filtered.length} ${filtered.length === 1 ? 'record' : 'record'}`;

    if (filtered.length === 0) {
        tableBody.innerHTML = '';
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');

    tableBody.innerHTML = filtered.map(record => {
        const badgeClass = FRAZIONE_STYLES[record.frazione] || 'bg-slate-100 text-slate-700 border-slate-200';
        const hasCoords = typeof record.lat === 'number' && typeof record.lng === 'number';

        const dotClass = (color) => {
            const isActive = record.semaforo === color;
            const base = {
                verde: isActive
                    ? 'bg-emerald-500 ring-2 ring-emerald-300/90 shadow-[0_0_10px_rgba(16,185,129,0.85)] scale-110'
                    : 'bg-emerald-950/80 border border-emerald-500/40 opacity-55 hover:opacity-100 hover:bg-emerald-500/50',
                giallo: isActive
                    ? 'bg-amber-400 ring-2 ring-amber-200/90 shadow-[0_0_10px_rgba(251,191,36,0.85)] scale-110'
                    : 'bg-amber-950/80 border border-amber-400/40 opacity-55 hover:opacity-100 hover:bg-amber-400/50',
                rosso: isActive
                    ? 'bg-rose-500 ring-2 ring-rose-300/90 shadow-[0_0_10px_rgba(244,63,94,0.85)] scale-110'
                    : 'bg-rose-950/80 border border-rose-500/40 opacity-55 hover:opacity-100 hover:bg-rose-500/50'
            };
            return `w-5 h-5 rounded-full transition-all cursor-pointer ${base[color]}`;
        };

        const semaforoTextColor = {
            verde: 'text-emerald-400',
            giallo: 'text-amber-300',
            rosso: 'text-rose-400'
        };

        return `
            <tr class="hover:bg-slate-50/80 transition-colors" data-row-id="${escapeHtml(record.id)}">
                <td class="py-3.5 px-5 whitespace-nowrap">
                    <div class="inline-flex items-center gap-1.5">
                        <button
                            type="button"
                            ${hasCoords ? `data-action="focus-map" data-id="${escapeHtml(record.id)}" title="Avvicina la mappa al punto ${escapeHtml(record.numero)}"` : 'disabled title="Nessuna coordinata sulla mappa"'}
                            class="font-mono text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 border border-slate-200/80 ${hasCoords ? 'hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-300 cursor-pointer transition' : 'opacity-60 cursor-default'}"
                        >
                            ${escapeHtml(record.numero)}
                        </button>
                        ${hasCoords ? `<button type="button" data-action="focus-map" data-id="${escapeHtml(record.id)}" title="Centra sulla mappa" class="p-1 rounded-md text-emerald-600 hover:bg-emerald-50 transition cursor-pointer">
                            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" d="M12 21s-6-5.373-6-10a6 6 0 1112 0c0 4.627-6 10-6 10z"/>
                                <circle cx="12" cy="11" r="2"/>
                            </svg>
                        </button>` : ''}
                    </div>
                </td>
                <td class="py-3.5 px-4">
                    <button
                        type="button"
                        data-action="open-send-sheet"
                        data-id="${escapeHtml(record.id)}"
                        title="Apri scheda invio in sola lettura"
                        class="font-medium text-slate-900 hover:text-emerald-700 underline decoration-slate-300 hover:decoration-emerald-500 underline-offset-4 text-left transition cursor-pointer"
                    >
                        ${escapeHtml(record.nome)}
                    </button>
                </td>
                <td class="py-3.5 px-4 whitespace-nowrap">
                    <span class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border ${badgeClass}">
                        ${escapeHtml(record.frazione)}
                    </span>
                </td>
                <td class="py-3.5 px-4 whitespace-nowrap">
                    <div data-action="cycle-semaforo" data-id="${escapeHtml(record.id)}" title="Clicca per cambiare stato (${escapeHtml(SEMAFORO_LABELS[record.semaforo])})" class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900 border border-slate-700 shadow-sm cursor-pointer select-none">
                        <button type="button" data-action="semaforo" data-id="${escapeHtml(record.id)}" data-value="verde" aria-label="Verde" class="${dotClass('verde')}"></button>
                        <button type="button" data-action="semaforo" data-id="${escapeHtml(record.id)}" data-value="giallo" aria-label="Giallo" class="${dotClass('giallo')}"></button>
                        <button type="button" data-action="semaforo" data-id="${escapeHtml(record.id)}" data-value="rosso" aria-label="Rosso" class="${dotClass('rosso')}"></button>
                        <span class="ml-0.5 text-[11px] font-semibold uppercase tracking-wide ${semaforoTextColor[record.semaforo] || 'text-slate-200'}">
                            ${escapeHtml(SEMAFORO_LABELS[record.semaforo])}
                        </span>
                    </div>
                </td>
                <td class="py-3 px-5">
                    <input
                        type="text"
                        data-action="note"
                        data-id="${escapeHtml(record.id)}"
                        value="${escapeHtml(record.note)}"
                        placeholder="Aggiungi nota..."
                        class="note-input w-full px-3 py-1.5 text-sm bg-transparent border border-transparent rounded-lg text-slate-700 placeholder:text-slate-400"
                    >
                </td>
                <td class="py-3.5 px-4 whitespace-nowrap text-right">
                    <div class="relative inline-flex items-center gap-1">
                        <button
                            type="button"
                            data-action="open-sheet"
                            data-id="${escapeHtml(record.id)}"
                            class="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition cursor-pointer"
                        >
                            Modifica
                        </button>
                        <button
                            type="button"
                            data-action="toggle-menu"
                            data-id="${escapeHtml(record.id)}"
                            title="Altre azioni"
                            aria-label="Altre azioni per punto ${escapeHtml(record.numero)}"
                            class="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                        >
                            <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                                <circle cx="12" cy="5" r="2"/>
                                <circle cx="12" cy="12" r="2"/>
                                <circle cx="12" cy="19" r="2"/>
                            </svg>
                        </button>
                        <div
                            class="${openRowMenuId === record.id ? '' : 'hidden'} absolute right-0 top-full mt-1 z-30 w-36 bg-white rounded-xl border border-slate-200 shadow-lg py-1 text-left"
                        >
                            <button
                                type="button"
                                data-action="request-delete"
                                data-id="${escapeHtml(record.id)}"
                                class="w-full px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 flex items-center gap-2 transition cursor-pointer"
                            >
                                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
                                </svg>
                                Elimina
                            </button>
                        </div>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

/* =========================================================
   5. EVENTI TABELLA E FILTRI
   ========================================================= */
searchInput.addEventListener('input', renderTable);
tipologiaFilter.addEventListener('change', renderTable);
frazioneFilter.addEventListener('change', renderTable);

tableBody.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (btn) {
        const action = btn.dataset.action;
        const record = records.find(r => r.id === btn.dataset.id);
        if (!record) return;

        if (action === 'semaforo') {
            e.stopPropagation();
            record.semaforo = btn.dataset.value;
            saveRecords();
            renderTable();
            renderMapMarkers();
        } else if (action === 'open-send-sheet') {
            openRowMenuId = null;
            openSendSheetModal(record);
        } else if (action === 'open-folder') {
            openFolderModal(record);
        } else if (action === 'open-sheet') {
            openRowMenuId = null;
            openPointSheetForEdit(record);
        } else if (action === 'share-whatsapp') {
            openRowMenuId = null;
            sendRecordWhatsApp(record);
        } else if (action === 'inline-edit-name') {
            openRowMenuId = null;
            startInlineNameEdit(record);
        } else if (action === 'toggle-menu') {
            e.stopPropagation();
            openRowMenuId = openRowMenuId === record.id ? null : record.id;
            renderTable();
        } else if (action === 'request-delete') {
            e.stopPropagation();
            openRowMenuId = null;
            openDeletePasswordModal(record);
        } else if (action === 'focus-map') {
            if (typeof record.lat === 'number' && typeof record.lng === 'number') {
                const mapWrapper = document.getElementById('map-wrapper');
                if (mapWrapper) {
                    mapWrapper.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
                map.flyTo([record.lat, record.lng], 17, { duration: 0.7 });
            }
        }
        return;
    }

    const cycleBox = e.target.closest('[data-action="cycle-semaforo"]');
    if (cycleBox) {
        const record = records.find(r => r.id === cycleBox.dataset.id);
        if (!record) return;
        const currentIdx = SEMAFORO_CYCLE.indexOf(record.semaforo);
        record.semaforo = SEMAFORO_CYCLE[(currentIdx + 1) % SEMAFORO_CYCLE.length];
        saveRecords();
        renderTable();
        renderMapMarkers();
    }
});

tableBody.addEventListener('input', (e) => {
    const input = e.target.closest('input[data-action="note"]');
    if (!input) return;
    const record = records.find(r => r.id === input.dataset.id);
    if (!record) return;
    record.note = input.value;
    saveRecords();
});

tableBody.addEventListener('change', (e) => {
    const select = e.target.closest('select[data-action="sheet-tipologia"]');
    if (!select) return;
    const record = records.find(r => r.id === select.dataset.id);
    if (!record) return;
    record.tipologia = select.value;
    saveRecords();
    renderTable();
    renderMapMarkers();
});

// Chiudi menu 3 puntini cliccando fuori dalla tabella
document.addEventListener('click', (e) => {
    if (!openRowMenuId) return;
    if (!e.target.closest('button[data-action="toggle-menu"]')) {
        openRowMenuId = null;
        renderTable();
    }
});

function openDeletePasswordModal(record) {
    pendingDeleteRecord = record;
    deletePasswordDesc.textContent = `Inserisci la password per eliminare il punto ${record.numero} — ${record.nome}.`;
    deletePasswordInput.value = '';
    deletePasswordError.classList.add('hidden');
    deletePasswordModal.classList.remove('hidden');
    deletePasswordModal.classList.add('flex');
    deletePasswordInput.focus();
}

function closeDeletePasswordModal() {
    deletePasswordModal.classList.add('hidden');
    deletePasswordModal.classList.remove('flex');
    pendingDeleteRecord = null;
    deletePasswordInput.value = '';
    deletePasswordError.classList.add('hidden');
}

document.getElementById('btn-close-delete-pwd').addEventListener('click', closeDeletePasswordModal);
document.getElementById('btn-cancel-delete-pwd').addEventListener('click', closeDeletePasswordModal);
deletePasswordModal.addEventListener('click', (e) => {
    if (e.target === deletePasswordModal) closeDeletePasswordModal();
});

deletePasswordForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!pendingDeleteRecord) return;
    if (deletePasswordInput.value !== DELETE_PASSWORD) {
        deletePasswordError.classList.remove('hidden');
        deletePasswordInput.focus();
        return;
    }
    records = records.filter(r => r.id !== pendingDeleteRecord.id);
    saveRecords();
    renderTable();
    renderMapMarkers();
    closeDeletePasswordModal();
});

/* =========================================================
   6. MODALE SOTTOCARTELLA
   ========================================================= */
const sendSheetModal = document.getElementById('send-sheet-modal');
const sendSheetNumber = document.getElementById('send-sheet-number');
const sendSheetTitle = document.getElementById('send-sheet-title');
const sendSheetMeta = document.getElementById('send-sheet-meta');
const sendSheetCoords = document.getElementById('send-sheet-coords');
const sendSheetMapsLink = document.getElementById('send-sheet-maps-link');
const sendSheetGpx = document.getElementById('send-sheet-gpx');
const sendSheetGpxLink = document.getElementById('send-sheet-gpx-link');
const sendSheetPhotos = document.getElementById('send-sheet-photos');
const sendSheetPhotosEmpty = document.getElementById('send-sheet-photos-empty');
const sendSheetNote = document.getElementById('send-sheet-note');
const btnSendSheetWhatsapp = document.getElementById('btn-send-sheet-whatsapp');
const btnSharePhotosOnly = document.getElementById('btn-share-photos-only');
const btnSendSheetEmail = document.getElementById('btn-send-sheet-email');
const sendSheetShareStatus = document.getElementById('send-sheet-share-status');
let currentSendRecord = null;

function setShareStatus(message = '') {
    if (!sendSheetShareStatus) return;
    if (!message) {
        sendSheetShareStatus.textContent = '';
        sendSheetShareStatus.classList.add('hidden');
        return;
    }
    sendSheetShareStatus.textContent = message;
    sendSheetShareStatus.classList.remove('hidden');
}

async function dataUrlToFile(dataUrl, filename) {
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    const mime = blob.type || 'image/jpeg';
    const ext = (mime.split('/')[1] || 'jpg').split(';')[0];
    return new File([blob], `${filename}.${ext}`, { type: mime });
}

function loadImage(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
    });
}

async function buildRecordPreviewCard(record) {
    const photos = Array.isArray(record.photos) ? record.photos : [];
    const cols = Math.min(3, Math.max(1, photos.length));
    const rows = photos.length ? Math.ceil(photos.length / cols) : 0;
    const width = 960;
    const headerH = 140;
    const metaH = 140;
    const photoCellH = 240;
    const photosH = rows ? rows * photoCellH + (rows + 1) * 16 : 0;
    const noteText = (record.note || '').trim() || 'Nessuna nota';
    const noteH = 120;
    const height = headerH + metaH + photosH + noteH + 32;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // Sfondo scheda
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, width, height);

    // Header
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, width, headerH);
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.roundRect(28, 32, 92, 76, 16);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(record.numero || '000', 74, 70);

    ctx.textAlign = 'left';
    ctx.font = 'bold 32px Inter, sans-serif';
    ctx.fillText(record.nome || 'Scheda punto', 142, 56);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '20px Inter, sans-serif';
    ctx.fillText(`${record.frazione || ''} · Stato: ${SEMAFORO_LABELS[record.semaforo] || record.semaforo}`, 142, 96);

    // Blocco coordinate / GPX
    const coordsText = (record.googleCoords || '').trim()
        || ((typeof record.lat === 'number' && typeof record.lng === 'number')
            ? `${record.lat.toFixed(5)}, ${record.lng.toFixed(5)}`
            : 'Non impostata');
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(28, headerH + 16, width - 56, metaH - 24, 16);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 20px Inter, sans-serif';
    ctx.fillText(`Coordinate: ${coordsText}`, 48, headerH + 56);
    ctx.fillStyle = '#475569';
    ctx.font = '18px Inter, sans-serif';
    ctx.fillText(`GPX: ${(record.gpxLink || '').trim() || 'Nessun link GPX'}`, 48, headerH + 92);

    // Griglia foto
    let cursorY = headerH + metaH + 8;
    if (rows > 0) {
        const gap = 16;
        const cellW = (width - 56 - gap * (cols - 1)) / cols;
        for (let i = 0; i < photos.length; i++) {
            const r = Math.floor(i / cols);
            const c = i % cols;
            const x = 28 + c * (cellW + gap);
            const y = cursorY + r * (photoCellH + gap);
            try {
                const img = await loadImage(photos[i]);
                const scale = Math.max(cellW / img.width, photoCellH / img.height);
                const sw = cellW / scale;
                const sh = photoCellH / scale;
                const sx = (img.width - sw) / 2;
                const sy = (img.height - sh) / 2;
                ctx.save();
                ctx.beginPath();
                ctx.roundRect(x, y, cellW, photoCellH, 14);
                ctx.clip();
                ctx.drawImage(img, sx, sy, sw, sh, x, y, cellW, photoCellH);
                ctx.restore();
            } catch (_) {
                ctx.fillStyle = '#e2e8f0';
                ctx.fillRect(x, y, cellW, photoCellH);
            }
        }
        cursorY += photosH + 8;
    }

    // Blocco note
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(28, cursorY, width - 56, noteH - 16, 16);
    ctx.fill();
    ctx.fillStyle = '#64748b';
    ctx.font = '700 15px Inter, sans-serif';
    ctx.fillText('NOTE', 48, cursorY + 32);
    ctx.fillStyle = '#0f172a';
    ctx.font = '20px Inter, sans-serif';
    ctx.fillText(noteText.slice(0, 120), 48, cursorY + 66);

    const dataUrl = canvas.toDataURL('image/png');
    const base64 = dataUrl.split(',')[1] || '';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: 'image/png' });
    const file = new File([blob], `scheda_${record.numero || 'punto'}_anteprima.png`, { type: 'image/png' });
    return { dataUrl, blob, file };
}

function buildRecordShareText(record) {
    const coordsText = (record.googleCoords || '').trim()
        || ((typeof record.lat === 'number' && typeof record.lng === 'number')
            ? `${record.lat.toFixed(5)}, ${record.lng.toFixed(5)}`
            : '');
    const gUrl = buildGoogleMapsUrl(coordsText);
    const lines = [
        `Scheda ${record.numero} — ${record.nome}`,
        `Frazione: ${record.frazione}`,
        `Stato: ${SEMAFORO_LABELS[record.semaforo] || record.semaforo}`
    ];
    if (coordsText) lines.push(`Posizione: ${coordsText}`);
    if (gUrl) lines.push(`Google Maps: ${gUrl}`);
    if (record.gpxLink) lines.push(`Traccia GPX: ${record.gpxLink}`);
    if (record.note) lines.push(`Note: ${record.note}`);
    if (Array.isArray(record.photos) && record.photos.length) {
        lines.push(`Foto allegate: ${record.photos.length}`);
    }
    return lines.join('\n');
}

function openSendSheetModal(record) {
    currentSendRecord = record;
    const coordsText = (record.googleCoords || '').trim()
        || ((typeof record.lat === 'number' && typeof record.lng === 'number')
            ? `${record.lat.toFixed(5)}, ${record.lng.toFixed(5)}`
            : '');
    const gUrl = buildGoogleMapsUrl(coordsText);
    const gpx = (record.gpxLink || '').trim();

    sendSheetNumber.textContent = record.numero;
    sendSheetTitle.textContent = record.nome;
    sendSheetMeta.textContent = `${record.frazione} · Semaforo ${SEMAFORO_LABELS[record.semaforo] || record.semaforo}`;

    sendSheetCoords.textContent = coordsText || 'Non impostata';
    if (gUrl) {
        sendSheetMapsLink.href = gUrl;
        sendSheetMapsLink.classList.remove('hidden');
    } else {
        sendSheetMapsLink.classList.add('hidden');
    }

    document.getElementById('btn-link-operai').onclick = () => condividiLink(record);
    sendSheetGpx.textContent = gpx || 'Nessun link GPX';
    if (gpx && /^https?:\/\//i.test(gpx)) {
        sendSheetGpxLink.href = gpx;
        sendSheetGpxLink.classList.remove('hidden');
    } else {
        sendSheetGpxLink.classList.add('hidden');
    }

    const photos = Array.isArray(record.photos) ? record.photos : [];
    if (photos.length) {
        sendSheetPhotosEmpty.classList.add('hidden');
        sendSheetPhotos.innerHTML = photos.map((src, idx) => `
            <div class="rounded-xl overflow-hidden border border-slate-200 aspect-square bg-slate-100">
                <img src="${src}" alt="Foto ${idx + 1}" class="w-full h-full object-cover">
            </div>
        `).join('');
    } else {
        sendSheetPhotos.innerHTML = '';
        sendSheetPhotosEmpty.classList.remove('hidden');
    }

    sendSheetNote.textContent = (record.note || '').trim() || 'Nessuna nota';

    const hasPhotos = Array.isArray(record.photos) && record.photos.length > 0;
    btnSharePhotosOnly.classList.toggle('hidden', !hasPhotos);

    const subject = encodeURIComponent(`Scheda ${record.numero} — ${record.nome}`);
    const body = encodeURIComponent(buildRecordShareText(record));
    setShareStatus('');
    btnSendSheetWhatsapp.href = `https://api.whatsapp.com/send?text=${body}`;
    btnSendSheetEmail.href = `mailto:?subject=${subject}&body=${body}`;

    sendSheetModal.classList.remove('hidden');
    sendSheetModal.classList.add('flex');
}

btnSendSheetWhatsapp.addEventListener('click', async (e) => {
    if (!currentSendRecord) return;
    const text = buildRecordShareText(currentSendRecord);
    const photos = Array.isArray(currentSendRecord.photos) ? currentSendRecord.photos : [];
    const fallbackUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    btnSendSheetWhatsapp.href = fallbackUrl;
    setShareStatus('');

    if (photos.length && navigator.share) {
        e.preventDefault();
        try {
            const previewCard = await buildRecordPreviewCard(currentSendRecord);
            const files = [previewCard.file];
            const canShareFiles = !navigator.canShare || navigator.canShare({ files });
            if (canShareFiles) {
                await navigator.share({
                    title: `Scheda ${currentSendRecord.numero} — ${currentSendRecord.nome}`,
                    text,
                    files
                });
                return;
            }
        } catch (err) {
            if (err && err.name === 'AbortError') return;
        }

        setShareStatus('Questo browser/anteprima non consente di inviare l’anteprima con foto direttamente a WhatsApp: usa "Scarica anteprima" e allegala nella chat.');
        window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
    }
});

btnSharePhotosOnly.addEventListener('click', async () => {
    if (!currentSendRecord) return;
    const photos = Array.isArray(currentSendRecord.photos) ? currentSendRecord.photos : [];
    if (!photos.length) {
        setShareStatus('Nessuna foto allegata a questo punto.');
        return;
    }
    const text = buildRecordShareText(currentSendRecord);
    setShareStatus('');

    try {
        const files = [];
        for (let i = 0; i < photos.length; i++) {
            const f = await dataUrlToFile(photos[i], `punto_${currentSendRecord.numero}_foto_${i + 1}`);
            files.push(f);
        }
        if (navigator.share && (!navigator.canShare || navigator.canShare({ files }))) {
            await navigator.share({
                title: `Foto ${currentSendRecord.numero} — ${currentSendRecord.nome}`,
                text,
                files
            });
            return;
        }
    } catch (err) {
        if (err && err.name === 'AbortError') return;
    }

    // Fallback su desktop/iframe: scarica le foto singolarmente e apre WhatsApp con posizione
    for (let i = 0; i < photos.length; i++) {
        try {
            const f = await dataUrlToFile(photos[i], `punto_${currentSendRecord.numero}_foto_${i + 1}`);
            const url = URL.createObjectURL(f);
            const a = document.createElement('a');
            a.href = url;
            a.download = f.name;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 4000);
        } catch (_) {
            // Ignora singola foto non scaricabile
        }
    }
    setShareStatus('Foto scaricate nei Download: allegale nella chat WhatsApp insieme alla posizione già pronta.');
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
});

function closeSendSheetModal() {
    setShareStatus('');
    sendSheetModal.classList.add('hidden');
    sendSheetModal.classList.remove('flex');
    currentSendRecord = null;
}

document.getElementById('btn-close-send-sheet').addEventListener('click', closeSendSheetModal);
document.getElementById('btn-close-send-sheet-footer').addEventListener('click', closeSendSheetModal);
sendSheetModal.addEventListener('click', (e) => {
    if (e.target === sendSheetModal) closeSendSheetModal();
});

function openFolderModal(record) {
    const folderPath = `/Rumo/${record.frazione.replace(/\s+/g, '_')}/${record.numero}`;
    folderModalTitle.textContent = `${record.numero} — ${record.nome}`;
    folderModalPath.textContent = folderPath;
    btnCopyPath.textContent = 'Copia percorso';

    const sampleFiles = [
        { name: `scheda_tecnica_${record.numero}.pdf`, meta: 'PDF · Scheda dimostrativa' },
        { name: `rilievo_fotografico_${record.numero}.jpg`, meta: 'JPG · Foto sopralluogo' },
        { name: `traccia_${record.numero}.gpx`, meta: 'GPX · Riferimento locale' }
    ];

    folderFilesList.innerHTML = sampleFiles.map(f => `
        <div class="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <div class="min-w-0">
                <p class="text-xs font-medium text-slate-800 truncate">${escapeHtml(f.name)}</p>
                <p class="text-[11px] text-slate-500">${escapeHtml(f.meta)}</p>
            </div>
            <span class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white border border-slate-200 text-slate-600 shrink-0">Demo</span>
        </div>
    `).join('');

    folderModal.classList.remove('hidden');
    folderModal.classList.add('flex');
}

function closeFolderModal() {
    folderModal.classList.add('hidden');
    folderModal.classList.remove('flex');
}

document.getElementById('btn-close-folder').addEventListener('click', closeFolderModal);
document.getElementById('btn-close-folder-footer').addEventListener('click', closeFolderModal);
folderModal.addEventListener('click', (e) => {
    if (e.target === folderModal) closeFolderModal();
});

btnCopyPath.addEventListener('click', () => {
    const text = folderModalPath.textContent;
    const temp = document.createElement('textarea');
    temp.value = text;
    document.body.appendChild(temp);
    temp.select();
    try {
        document.execCommand('copy');
        btnCopyPath.textContent = 'Copiato!';
        setTimeout(() => { btnCopyPath.textContent = 'Copia percorso'; }, 1500);
    } catch (err) {
        console.warn('Copia non riuscita:', err);
    }
    document.body.removeChild(temp);
});

/* =========================================================
   7. MODALE NUOVO RECORD (DA TABELLA)
   ========================================================= */
// Il pulsante nella barra del database attiva direttamente la creazione sulla mappa
document.getElementById('btn-add-record').addEventListener('click', () => {
    setAddingPointMode(true);
    const mapWrapper = document.getElementById('map-wrapper');
    if (mapWrapper) {
        mapWrapper.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
});

function closeNewRecordModal() {
    newRecordModal.classList.add('hidden');
    newRecordModal.classList.remove('flex');
}

document.getElementById('btn-close-new').addEventListener('click', closeNewRecordModal);
document.getElementById('btn-cancel-new').addEventListener('click', closeNewRecordModal);
newRecordModal.addEventListener('click', (e) => {
    if (e.target === newRecordModal) closeNewRecordModal();
});

newRecordForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const record = normalizeRecord({
        id: `rec-${Date.now()}`,
        numero: newNumeroInput.value.trim(),
        nome: newNomeInput.value.trim(),
        tipologia: newRecordTipologiaInput.value,
        frazione: newFrazioneInput.value,
        semaforo: newSemaforoInput.value,
        note: newNoteInput.value.trim(),
        lat: null,
        lng: null
    });
    records.push(record);
    saveRecords();
    renderTable();
    renderMapMarkers();
    closeNewRecordModal();
});

/* =========================================================
   8. MODALITÀ "NUOVO PUNTO" E MODALE SCHEDA PUNTO
   ========================================================= */
function buildGoogleMapsUrl(coordsText) {
    const raw = (coordsText || '').trim();
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) return raw;
    return `https://www.google.com/maps?q=${encodeURIComponent(raw)}`;
}

function sendRecordWhatsApp(record) {
    const coordsText = (record.googleCoords || '').trim()
        || ((typeof record.lat === 'number' && typeof record.lng === 'number')
            ? `${record.lat.toFixed(5)}, ${record.lng.toFixed(5)}`
            : '');
    const gUrl = buildGoogleMapsUrl(coordsText);
    const lines = [
        `*Scheda ${record.numero} — ${record.nome}*`,
        `Frazione: ${record.frazione}`,
        `Stato: ${SEMAFORO_LABELS[record.semaforo] || record.semaforo}`
    ];
    if (coordsText) lines.push(`Coordinate: ${coordsText}`);
    if (gUrl) lines.push(`Google Maps: ${gUrl}`);
    if (record.gpxLink) lines.push(`Traccia GPX: ${record.gpxLink}`);
    if (record.note) lines.push(`Note: ${record.note}`);

    const waUrl = `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
}

function startInlineNameEdit(record) {
    const row = tableBody.querySelector(`tr[data-row-id="${CSS.escape(record.id)}"]`);
    if (!row) return;
    const nameCell = row.children[1];
    if (!nameCell) return;

    nameCell.innerHTML = `
        <div class="flex flex-col gap-1.5">
            <input
                type="text"
                data-inline-name-input
                value="${escapeHtml(record.nome)}"
                class="w-full px-2.5 py-1.5 text-sm bg-white border border-emerald-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
            <div class="flex items-center gap-1.5">
                <button type="button" data-inline-save class="px-2.5 py-0.5 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md cursor-pointer">Salva</button>
                <button type="button" data-inline-cancel class="px-2.5 py-0.5 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer">Annulla</button>
            </div>
        </div>
    `;

    const input = nameCell.querySelector('[data-inline-name-input]');
    const saveBtn = nameCell.querySelector('[data-inline-save]');
    const cancelBtn = nameCell.querySelector('[data-inline-cancel]');

    const commit = () => {
        const nextName = input.value.trim();
        if (nextName) {
            record.nome = nextName;
            saveRecords();
        }
        renderTable();
    };

    saveBtn.addEventListener('click', commit);
    cancelBtn.addEventListener('click', renderTable);
    input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
            ev.preventDefault();
            commit();
        } else if (ev.key === 'Escape') {
            renderTable();
        }
    });
    input.focus();
    input.select();
}

function updateSheetLinks() {
    const gUrl = buildGoogleMapsUrl(sheetGoogleCoordsInput.value);
    if (gUrl) {
        sheetGoogleLink.href = gUrl;
        sheetGoogleLink.classList.remove('hidden');
    } else {
        sheetGoogleLink.classList.add('hidden');
    }

    const gpx = sheetGpxLinkInput.value.trim();
    if (gpx && /^https?:\/\//i.test(gpx)) {
        sheetGpxOpen.href = gpx;
        sheetGpxOpen.classList.remove('hidden');
    } else {
        sheetGpxOpen.classList.add('hidden');
    }
}

function renderSheetPhotos() {
    if (!currentSheetPhotos.length) {
        sheetPhotosPreview.innerHTML = '';
        sheetPhotosEmpty.classList.remove('hidden');
        return;
    }
    sheetPhotosEmpty.classList.add('hidden');
    sheetPhotosPreview.innerHTML = currentSheetPhotos.map((src, idx) => `
        <div class="relative group rounded-xl overflow-hidden border border-slate-200 aspect-square bg-slate-100">
            <img src="${src}" alt="Foto ${idx + 1}" class="w-full h-full object-cover">
            <button
                type="button"
                data-remove-photo="${idx}"
                aria-label="Rimuovi foto"
                class="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-900/75 text-white flex items-center justify-center text-xs hover:bg-rose-600 transition cursor-pointer"
            >&times;</button>
        </div>
    `).join('');
}

sheetGoogleCoordsInput.addEventListener('input', updateSheetLinks);
sheetGpxLinkInput.addEventListener('input', updateSheetLinks);

if (sheetGpxFileInput) {
    sheetGpxFileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        sheetGpxLinkInput.value = file.name;
        updateSheetLinks();
        sheetGpxFileInput.value = '';
    });
}

const TIPOLOGIA_PREFIX = {
    parco: 'Parco ',
    sentiero: 'Sentiero ',
    marciapiede: 'Marciapiede '
};
const TIPOLOGIA_PREFIX_LIST = Object.values(TIPOLOGIA_PREFIX);

function syncTipologiaSelects(preserveSelection = true) {
    const all = getAllTipologie();
    const prevFilter = preserveSelection ? tipologiaFilter.value : 'all';
    const prevSheet = preserveSelection ? sheetTipologiaInput.value : 'parco';
    const prevNew = preserveSelection ? newTipologiaInput.value : 'parco';

    tipologiaFilter.innerHTML = [
        '<option value="all">Tutte le tipologie</option>',
        ...all.map(t => `<option value="${escapeHtml(t.value)}">${escapeHtml(t.label)}</option>`)
    ].join('');
    tipologiaFilter.value = all.some(t => t.value === prevFilter) ? prevFilter : 'all';

    const optionsHtml = all.map(t => `<option value="${escapeHtml(t.value)}">${escapeHtml(t.label)}</option>`).join('');
    sheetTipologiaInput.innerHTML = optionsHtml;
    sheetTipologiaInput.value = all.some(t => t.value === prevSheet) ? prevSheet : 'parco';

    if (newTipologiaInput) {
        newTipologiaInput.innerHTML = optionsHtml;
        newTipologiaInput.value = all.some(t => t.value === prevNew) ? prevNew : 'parco';
    }
}

btnTipologiaMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    tipologiaMenuPopover.classList.toggle('hidden');
});

btnAddTipologia.addEventListener('click', (e) => {
    e.stopPropagation();
    tipologiaMenuPopover.classList.add('hidden');
    addTipologiaBox.classList.remove('hidden');
    newTipologiaInput.value = '';
    newTipologiaInput.focus();
});

function addCustomTipologia() {
    const rawLabel = newTipologiaInput.value.trim();
    if (!rawLabel) return;
    const value = rawLabel.toLowerCase().replace(/\s+/g, ' ');
    const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);

    const exists = getAllTipologie().some(t => t.value === value);
    if (!exists) {
        customTipologie.push({ value, label });
        saveCustomTipologie();
    }

    syncTipologiaSelects(true);
    sheetTipologiaInput.value = value;
    addTipologiaBox.classList.add('hidden');
    newTipologiaInput.value = '';
    applyTipologiaPrefixToName(value, { forcePrefix: true });
}

btnSaveTipologia.addEventListener('click', addCustomTipologia);
newTipologiaInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
        ev.preventDefault();
        addCustomTipologia();
    } else if (ev.key === 'Escape') {
        addTipologiaBox.classList.add('hidden');
    }
});

document.addEventListener('click', (e) => {
    if (!e.target.closest('#tipologia-menu-popover') && !e.target.closest('#btn-tipologia-menu')) {
        tipologiaMenuPopover.classList.add('hidden');
    }
});

function applyTipologiaPrefixToName(tipologia, { forcePrefix = false } = {}) {
    const found = getAllTipologie().find(t => t.value === tipologia);
    const prefix = TIPOLOGIA_PREFIX[tipologia] || (found ? `${found.label} ` : '');
    if (!prefix) return;

    const currentName = sheetNomeInput.value.trim();
    const hasAutoPrefix = TIPOLOGIA_PREFIX_LIST.some(p =>
        currentName.toLowerCase().startsWith(p.trim().toLowerCase())
    ) || customTipologie.some(t =>
        currentName.toLowerCase().startsWith(`${t.label.toLowerCase()} `)
    );

    if (!currentName) {
        sheetNomeInput.value = prefix;
    } else if (hasAutoPrefix) {
        const rest = currentName.replace(/^(parco|sentiero|marciapiede)\s*/i, '');
        sheetNomeInput.value = prefix + rest;
    } else if (forcePrefix) {
        sheetNomeInput.value = prefix + currentName;
    }
}

sheetTipologiaInput.addEventListener('change', () => {
    applyTipologiaPrefixToName(sheetTipologiaInput.value, { forcePrefix: true });
});

sheetPhotosInput.addEventListener('change', (e) => {
    const files = Array.from(e.target.files || []);
    files.forEach(file => {
        if (!file.type.startsWith('image/')) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            if (typeof ev.target.result === 'string') {
                currentSheetPhotos.push(ev.target.result);
                renderSheetPhotos();
            }
        };
        reader.readAsDataURL(file);
    });
    sheetPhotosInput.value = '';
});

sheetPhotosPreview.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-remove-photo]');
    if (!btn) return;
    const idx = parseInt(btn.dataset.removePhoto, 10);
    if (Number.isFinite(idx)) {
        currentSheetPhotos.splice(idx, 1);
        renderSheetPhotos();
    }
});

function setAddingPointMode(enabled) {
    isAddingPointMode = Boolean(enabled);
    mapEl.classList.toggle('adding-point-mode', isAddingPointMode);
    if (isAddingPointMode) {
        addingPointBanner.classList.remove('hidden');
        addingPointBanner.classList.add('flex');
    } else {
        addingPointBanner.classList.add('hidden');
        addingPointBanner.classList.remove('flex');
    }
}

btnCancelPointMode.addEventListener('click', () => {
    setAddingPointMode(false);
    if (repickingPointId) {
        const rec = records.find(r => r.id === repickingPointId);
        repickingPointId = null;
        if (rec) openPointSheetForEdit(rec);
    }
});

btnRepickCoords.addEventListener('click', () => {
    const targetId = editingPointId;
    if (!targetId) return;
    repickingPointId = targetId;
    pointSheetModal.classList.add('hidden');
    pointSheetModal.classList.remove('flex');
    setAddingPointMode(true);
    const mapWrapper = document.getElementById('map-wrapper');
    if (mapWrapper) {
        mapWrapper.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
});

map.on('click', (e) => {
    if (!isAddingPointMode) {
        // Un clic alterna tra zoom ravvicinato sul punto cliccato e ritorno alla mappa originale
        if (map.getZoom() > 15) {
            map.flyTo(RUMO_CENTER, 15, { animate: true, duration: 0.5 });
        } else {
            map.flyTo(e.latlng, 19, { animate: true, duration: 0.5 });
        }
        return;
    }
    pendingCoords = { lat: e.latlng.lat, lng: e.latlng.lng };
    setAddingPointMode(false);

    if (repickingPointId) {
        const record = records.find(r => r.id === repickingPointId);
        repickingPointId = null;
        if (record) {
            record.lat = pendingCoords.lat;
            record.lng = pendingCoords.lng;
            record.googleCoords = `${pendingCoords.lat.toFixed(5)}, ${pendingCoords.lng.toFixed(5)}`;
            saveRecords();
            renderTable();
            renderMapMarkers();
            openPointSheetForEdit(record);
            return;
        }
    }

    editingPointId = null;
    setAddingPointMode(false);

    const nextNum = getNextNumero();
    const coordsStr = `${pendingCoords.lat.toFixed(5)}, ${pendingCoords.lng.toFixed(5)}`;
    pointSheetNumber.textContent = nextNum;
    pointSheetTitle.textContent = 'Nuova Scheda Punto';
    pointSheetCoords.textContent = coordsStr;
    sheetNomeInput.value = '';
    sheetTipologiaInput.value = 'parco';
    applyTipologiaPrefixToName(sheetTipologiaInput.value);
    sheetFrazioneInput.value = 'Marcena';
    sheetSemaforoInput.value = 'verde';
    sheetGoogleCoordsInput.value = coordsStr;
    sheetGpxLinkInput.value = '';
    currentSheetPhotos = [];
    renderSheetPhotos();
    updateSheetLinks();
    sheetNoteInput.value = '';

    pointSheetModal.classList.remove('hidden');
    pointSheetModal.classList.add('flex');
    sheetNomeInput.focus();
});

function openPointSheetForEdit(record) {
    editingPointId = record.id;
    pendingCoords = (typeof record.lat === 'number' && typeof record.lng === 'number')
        ? { lat: record.lat, lng: record.lng }
        : null;

    const coordsStr = pendingCoords
        ? `${pendingCoords.lat.toFixed(5)}, ${pendingCoords.lng.toFixed(5)}`
        : '';

    pointSheetNumber.textContent = record.numero;
    pointSheetTitle.textContent = `Scheda Punto ${record.numero}`;
    pointSheetCoords.textContent = coordsStr || 'Nessuna coordinata sulla mappa';
    sheetNomeInput.value = record.nome;
    sheetTipologiaInput.value = record.tipologia || inferTipologia(record.nome);
    sheetFrazioneInput.value = record.frazione;
    sheetSemaforoInput.value = record.semaforo;
    sheetGoogleCoordsInput.value = record.googleCoords || coordsStr;
    sheetGpxLinkInput.value = record.gpxLink || '';
    currentSheetPhotos = Array.isArray(record.photos) ? [...record.photos] : [];
    renderSheetPhotos();
    updateSheetLinks();
    sheetNoteInput.value = record.note;

    pointSheetModal.classList.remove('hidden');
    pointSheetModal.classList.add('flex');
    sheetNomeInput.focus();
}

function closePointSheetModal() {
    pointSheetModal.classList.add('hidden');
    pointSheetModal.classList.remove('flex');
    pendingCoords = null;
    editingPointId = null;
}

document.getElementById('btn-close-sheet').addEventListener('click', closePointSheetModal);
document.getElementById('btn-cancel-sheet').addEventListener('click', closePointSheetModal);
pointSheetModal.addEventListener('click', (e) => {
    if (e.target === pointSheetModal) closePointSheetModal();
});

pointSheetForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (editingPointId) {
        const record = records.find(r => r.id === editingPointId);
        if (record) {
            record.nome = sheetNomeInput.value.trim();
            record.tipologia = sheetTipologiaInput.value;
            record.frazione = sheetFrazioneInput.value;
            record.semaforo = sheetSemaforoInput.value;
            record.googleCoords = sheetGoogleCoordsInput.value.trim();
            record.gpxLink = sheetGpxLinkInput.value.trim();
            record.photos = [...currentSheetPhotos];
            record.note = sheetNoteInput.value.trim();
        }
    } else {
        const newRec = normalizeRecord({
            id: `rec-${Date.now()}`,
            numero: pointSheetNumber.textContent.trim(),
            nome: sheetNomeInput.value.trim(),
            tipologia: sheetTipologiaInput.value,
            frazione: sheetFrazioneInput.value,
            semaforo: sheetSemaforoInput.value,
            googleCoords: sheetGoogleCoordsInput.value.trim(),
            gpxLink: sheetGpxLinkInput.value.trim(),
            photos: [...currentSheetPhotos],
            note: sheetNoteInput.value.trim(),
            lat: pendingCoords ? pendingCoords.lat : null,
            lng: pendingCoords ? pendingCoords.lng : null
        });
        records.push(newRec);
    }

    saveRecords();
    renderTable();
    renderMapMarkers();
    closePointSheetModal();
});

function avvisa(testo) {
    const a = document.createElement('div');
    a.textContent = testo;
    a.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:99999;padding:8px 12px;border-radius:10px;background:#b45309;color:#fff;font-size:13px';
    document.body.appendChild(a);
}
function avviaFirebase() {
// ===== FIREBASE =====
firebase.initializeApp(firebaseConfig);
const db = firebase.database(), auth = firebase.auth();
const salvaLocale = saveRecords;
const noto = {}, idFoto = {}, datiFoto = {}; // ultimo stato del server
let pronto = false, attesa = 0, online = false, timerDb = null, coda = Promise.resolve();

const badge = document.createElement('div');
badge.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;padding:6px 10px;border-radius:99px;background:#0f172a;color:#fff;font-size:12px';
const login = document.createElement('div');
login.className = 'accesso';
    login.innerHTML = `<div class="a-testa"><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M2 54 20 24l9 14 9-20 24 36z" fill="#ffffff" opacity=".25"/><path d="M32 52V34m0 6C20 40 16 30 17 22c11 0 15 8 15 18zm0-6c0-11 7-18 17-18 0 11-6 19-17 18z" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
        <h1>Comune di Rumo</h1><p>Gestione del verde pubblico</p></div>
        <div class="a-scheda"><label>Email<input id="l-mail" type="email" autocomplete="username"></label>
        <label>Password<input id="l-pw" type="password" autocomplete="current-password"></label>
        <button id="l-ok">Accedi</button><small id="l-err" role="alert"></small></div>`;
    login.onkeydown = e => { if (e.key === 'Enter') document.getElementById('l-ok').click(); };
    document.body.append(login, badge);
const $ = id => document.getElementById(id);
$('l-ok').onclick = () => auth.signInWithEmailAndPassword($('l-mail').value, $('l-pw').value)
    .catch(() => $('l-err').textContent = 'Email o password errate');

const errore = e => { console.warn(e); badge.textContent = 'Errore: ' + (e.code || e.message); };
const firma = r => JSON.stringify(normalizeRecord(r));

const stato = () => badge.textContent = !online ? 'Offline: non chiudere' : attesa ? 'Salvo…' : 'Sincronizzato';
const scrivi = p => {
    attesa++; stato();
    p.then(() => { attesa--; stato(); }).catch(e => { attesa--; errore(e); });
};
db.ref('.info/connected').on('value', s => { online = s.val(); stato(); });

async function hash(s) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
async function riduci(src) {
    if (src.length < 400000) return src;
    const img = await loadImage(src);
    let lato = 1600, out;
    do {
        const k = Math.min(1, lato / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = img.width * k; c.height = img.height * k;
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        out = c.toDataURL('image/jpeg', 0.75);
        lato *= 0.8;
    } while (out.length > 900000);
    return out;
}

async function invia() {
    if (!pronto) return;
    for (const r of [...records]) {
        if (noto[r.id] === firma(r)) continue;
        const ids = [];
        for (let i = 0; i < r.photos.length; i++) {
            r.photos[i] = await riduci(r.photos[i]);
            const id = await hash(r.photos[i]);
            if (!datiFoto[id]) {
                datiFoto[id] = r.photos[i];
                scrivi(db.ref('foto/' + id).set(r.photos[i]));
            }
            ids.push(id);
        }
        noto[r.id] = firma(r);
        idFoto[r.id] = ids;
        scrivi(db.ref('punti/' + r.id).set({ ...normalizeRecord(r), photos: ids }));
    }
    Object.keys(noto).filter(id => !records.some(r => r.id === id)).forEach(id => {
        delete noto[id];
        scrivi(db.ref('punti/' + id).remove());
    });
    customTipologie.forEach(t => scrivi(db.ref('tipologie/' + t.value.replace(/[.#$\[\]\/]/g, '_')).set(t)));
}
const accoda = f => coda = coda.then(f).catch(errore);

saveRecords = function () {
    salvaLocale();
    clearTimeout(timerDb);
    timerDb = setTimeout(() => accoda(invia), 800);
};

async function ricevi(snap) {
    const primo = !pronto;
    pronto = true;
    if (primo && !snap.exists()) return invia(); // database vuoto: carica i dati locali
    if (!primo) await invia(); // prima salva le modifiche in sospeso
    const nuovi = [];
    for (const dati of Object.values(snap.val() || {})) {
        const foto = [];
        for (const id of dati.photos || []) {
            if (!datiFoto[id]) {
                datiFoto[id] = (await db.ref('foto/' + id).once('value')).val();
            }
            foto.push(datiFoto[id]);
        }
        const r = normalizeRecord({ ...dati, photos: foto });
        noto[r.id] = firma(r);
        const esistente = records.find(x => x.id === r.id);
        nuovi.push(esistente ? Object.assign(esistente, r) : r);
    }
    Object.keys(noto).filter(id => !nuovi.some(r => r.id === id)).forEach(id => delete noto[id]);
    records = nuovi.sort((a, b) => a.numero.localeCompare(b.numero));
    salvaLocale();
    if (!/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
        renderTable();
        renderMapMarkers();
    }
    aggiornaCrescita();
}

auth.onAuthStateChanged(user => {
    db.ref('punti').off(); db.ref('tipologie').off(); pronto = false;
    login.style.display = user ? 'none' : 'flex';
    if (!user) return;
    db.ref('tipologie').on('value', s => {
        Object.values(s.val() || {}).forEach(t => {
            if (!getAllTipologie().some(x => x.value === t.value)) customTipologie.push(t);
        });
        saveCustomTipologie();
        syncTipologiaSelects();
    }, errore);
    db.ref('punti').on('value', snap => accoda(() => ricevi(snap)), errore);
});

}
try {
    if (Object.values(firebaseConfig).some(v => v.includes('INCOLLA'))) {
        avvisa('Firebase non configurato: i dati restano solo in questo browser.');
    } else {
        avviaFirebase();
    }
} catch (e) {
    console.error(e);
    avvisa('Errore Firebase, dati solo in questo browser: ' + e.message);
}

// Avvio iniziale
syncTipologiaSelects(false);
renderTable();
renderMapMarkers();
    

// ===== LINK PER GLI OPERAI =====
const chiaveGpx = nome => nome.replace(/[.#$\[\]\/]/g, '_');

// tiene solo le coordinate, al massimo circa 2000 punti
function compattaGpx(testo) {
    const xml = new DOMParser().parseFromString(testo, 'application/xml');
    let seg = [...xml.getElementsByTagName('trkseg')].map(s => [...s.getElementsByTagName('trkpt')]);
    seg.push([...xml.getElementsByTagName('rtept')]);
    seg = seg.filter(s => s.length);
    const passo = Math.ceil(seg.reduce((n, s) => n + s.length, 0) / 2000);
    if (!seg.length) return '';
    return '<gpx><trk>' + seg.map(s => '<trkseg>' + s.filter((x, i) => i % passo === 0 || i === s.length - 1)
        .map(x => `<trkpt lat="${+x.getAttribute('lat')}" lon="${+x.getAttribute('lon')}"/>`).join('') + '</trkseg>').join('') + '</trk></gpx>';
}
const tracceNuove = {};
const salvaSenzaTraccia = saveRecords;
saveRecords = function () {
    records.forEach(r => {
        const nome = (r.gpxLink || '').trim();
        if (tracceNuove[nome]) { r.gpxData = tracceNuove[nome]; r.gpxNome = nome; }
        else if (r.gpxNome && r.gpxNome !== nome) { r.gpxData = ''; r.gpxNome = ''; }
    });
    salvaSenzaTraccia();
};
document.getElementById('sheet-gpx-file').addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    const traccia = compattaGpx(await file.text());
    if (!traccia) return alert('Nel file non c’è nessun percorso.');
    tracceNuove[file.name] = traccia;
    alert('Traccia pronta. Ora salva il punto.');
}, { capture: true });

function chiediGpx(nome) {
    return new Promise(fine => {
        const d = document.createElement('dialog');
        d.style.cssText = 'border:0;border-radius:18px;padding:20px;max-width:90vw';
        d.innerHTML = '<p><b>La traccia non è ancora online.</b><br>Scegli il file <span></span> per caricarla e creare il link.</p><input type="file" accept=".gpx" style="margin:14px 0;display:block"><button type="button">Annulla</button>';
        d.querySelector('span').textContent = nome;
        const chiudi = testo => { d.close(); d.remove(); fine(testo); };
        d.querySelector('input').onchange = async e => chiudi(await e.target.files[0].text());
        d.querySelector('button').onclick = () => chiudi('');
        d.oncancel = () => chiudi('');
        document.body.appendChild(d);
        d.showModal();
    });
}

async function condividiLink(record) {
    try {
        const db = firebase.database();
        const rif = db.ref('linkPunti/' + record.id);
        let token = (await rif.once('value')).val();
        if (!token) {
            token = crypto.randomUUID();
            await rif.set(token);
        }
        const nomeGpx = (record.gpxLink || '').trim();
        let gpx = '';
        if (nomeGpx && !/^https?:/i.test(nomeGpx)) {
            gpx = record.gpxNome === nomeGpx ? record.gpxData : '';
            if (!gpx) { // punti caricati con la versione precedente: si chiede una volta sola
                const vecchia = (await db.ref('gpx/' + chiaveGpx(nomeGpx)).once('value')).val() || await chiediGpx(nomeGpx);
                if (!vecchia) return;
                gpx = compattaGpx(vecchia);
                if (!gpx) return alert('Nel file non c’è nessun percorso.');
                Object.assign(records.find(r => r.id === record.id) || record, { gpxData: gpx, gpxNome: nomeGpx });
                saveRecords();
            }
        }
        const { numero, nome, tipologia, frazione, note, lat, lng, googleCoords, gpxLink } = record;
        await db.ref('condivisi/' + token).set({ numero, nome, tipologia, frazione, note, lat, lng, googleCoords, gpxLink, gpx });
        const url = new URL('punto.html?id=' + token, location.href).href;
        if (navigator.share) await navigator.share({ title: nome, url }).catch(() => prompt('Copia il link:', url));
        else prompt('Copia il link:', url);
    } catch (e) {
        alert('Link non creato. Controlla accesso e regole Firebase. ' + e.message);
    }
}

// ===== CRESCITA ERBA E SEMAFORO AUTOMATICO =====
const FATTORI = { tempo: 'Tempo', meteo: 'Meteo', misto: 'Tempo & meteo', manuale: 'Manuale' };
const STAGIONE = [0, 0, .2, .5, .9, 1, .9, .8, .7, .4, .1, 0]; // riserva se manca il meteo
let globali = JSON.parse(localStorage.getItem('rumo_globali') || 'null') || { intervallo: 30, fattore: 'misto' };
const cacheMeteo = {}, oggiParti = {}, conteggi = {}, chiaviMeteo = {};
const isoOggi = () => new Date().toLocaleDateString('sv-SE');

function meteo(r) {
    const chiave = `latitude=${(r.lat ?? 46.44).toFixed(2)}&longitude=${(r.lng ?? 11.02).toFixed(2)}`;
    chiaviMeteo[r.id] = chiave;
    cacheMeteo[chiave] ??= fetch(`https://api.open-meteo.com/v1/forecast?${chiave}&daily=temperature_2m_mean,precipitation_sum,sunshine_duration&past_days=92&forecast_days=1&timezone=Europe%2FRome`)
        .then(res => res.json())
        .then(({ daily: d }) => Object.fromEntries(d.time.map((giorno, i) => {
            const T = d.temperature_2m_mean[i];
            const pioggia = d.precipitation_sum.slice(Math.max(0, i - 6), i + 1).reduce((a, b) => a + (b || 0), 0);
            const caldo = Math.min(1, Math.max(0, (T - 5) / 13)) * (T > 24 ? .7 : 1);
            const acqua = Math.min(1, .4 + pioggia / 25);
            const sole = .7 + .3 * Math.min(1, d.sunshine_duration[i] / 36000);
            if (giorno === isoOggi()) oggiParti[chiave] = [caldo, acqua, sole];
            return [giorno, caldo * acqua * sole];
        })))
        .catch(() => { delete cacheMeteo[chiave]; return {}; });
    return cacheMeteo[chiave];
}

async function valuta(r) {
    const fattore = r.fattore || globali.fattore;
    if (!r.ultimoIntervento || fattore === 'manuale') return null;
    const dati = fattore === 'tempo' ? {} : await meteo(r);
    let giorni = 0, crescita = 0;
    const g = new Date(r.ultimoIntervento + 'T12:00:00');
    for (g.setDate(g.getDate() + 1); g.toLocaleDateString('sv-SE') <= isoOggi(); g.setDate(g.getDate() + 1)) {
        giorni++;
        crescita += dati[g.toLocaleDateString('sv-SE')] ?? STAGIONE[g.getMonth()];
    }
    const valore = { tempo: giorni, meteo: crescita, misto: (giorni + crescita) / 2 }[fattore];
    conteggi[r.id] = `Giorni trascorsi: ${giorni}` + (fattore === 'tempo' ? '' : ` · crescita: ${crescita.toFixed(1)}`)
        + ` · conteggio: ${valore.toFixed(1)} su ${r.intervallo || globali.intervallo}`;
    return valore / (r.intervallo || globali.intervallo);
}

async function aggiornaCrescita() {
    let cambiato = false;
    for (const r of [...records]) {
        const q = await valuta(r);
        if (q === null) continue;
        const stato = q >= 1 ? 'rosso' : q >= .75 ? 'giallo' : 'verde';
        if (r.semaforo !== stato) { r.semaforo = stato; cambiato = true; }
    }
    if (cambiato) { saveRecords(); renderTable(); renderMapMarkers(); }
    if (!/INPUT|SELECT/.test(document.activeElement.tagName)) disegnaInterventi();
}

const icona = d => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const IC = {
    casa: 'M3 11 12 4l9 7M5 10v10h14V10M10 20v-6h4v6',
    erba: 'M3 20h18M12 20c0-7 1-11 4-15M12 20c-1-5-3-8-7-10M12 20c1-4 4-7 8-7',
    giu: 'M12 4v11m-5-5 5 5 5-5M5 20h14',
    su: 'M12 15V4M7 9l5-5 5 5M5 20h14',
    ok: 'M5 13l4 4L19 7'
};
const principale = document.querySelector('main');
const vista = document.createElement('section');
vista.className = 'interventi';
principale.after(vista);
const nav = document.createElement('nav');
nav.className = 'schede';
nav.innerHTML = `<a href="#home">${icona(IC.casa)}Home</a><a href="#interventi">${icona(IC.erba)}Interventi</a>`;
document.querySelector('header').after(nav);

const opzioni = (scelto, predefinito) => (predefinito ? `<option value="">${predefinito}</option>` : '') +
    Object.entries(FATTORI).map(([v, t]) => `<option value="${v}" ${v === scelto ? 'selected' : ''}>${t}</option>`).join('');
const pulito = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const aperti = new Set();
let tempo = '<p>Carico il meteo…</p>';

async function meteoAttuale() {
    try {
        const res = await fetch('https://api.open-meteo.com/v1/forecast?latitude=46.44&longitude=11.02&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m&timezone=Europe%2FRome');
        const c = (await res.json()).current;
        const n = c.weather_code;
        const cielo = n === 0 ? 'Sereno' : n <= 2 ? 'Poco nuvoloso' : n === 3 ? 'Coperto' : n <= 48 ? 'Nebbia' : n <= 67 ? 'Pioggia' : n <= 77 ? 'Neve' : n <= 82 ? 'Rovesci' : n <= 86 ? 'Rovesci di neve' : 'Temporale';
        tempo = `<div><b>${Math.round(c.temperature_2m)}°C</b><span>${cielo}</span></div>
            <p>Umidità ${c.relative_humidity_2m}% · Pioggia ${c.precipitation} mm · Vento ${Math.round(c.wind_speed_10m)} km/h</p>
            <small>Rumo, ore ${c.time.slice(11)} · Open-Meteo.com</small>`;
    } catch (e) {
        tempo = '<p>Meteo non disponibile.</p>';
    }
    disegnaInterventi();
}

async function oggiTesto(r) {
    const dati = await meteo(r);
    const parti = oggiParti[chiaviMeteo[r.id]];
    if (dati[isoOggi()] === undefined || !parti) return 'Oggi: meteo non disponibile';
    const n = x => x.toFixed(2).replace('.', ',');
    return `Oggi: +${n(dati[isoOggi()])} (temperatura ${n(parti[0])} × pioggia ${n(parti[1])} × sole ${n(parti[2])})`;
}

async function disegnaInterventi() {
    if (location.hash !== '#interventi') return;
    const elenco = [...records];
    const quote = await Promise.all(elenco.map(valuta));
    const oggi = await Promise.all(elenco.map(oggiTesto));
    vista.innerHTML = `<div class="meteo">${tempo}</div>
        <div class="strumenti">
            <button data-az="json">${icona(IC.giu)}Backup</button>
            <button data-az="csv">${icona(IC.giu)}Tabella CSV</button>
            <label>${icona(IC.su)}Importa<input type="file" accept=".json" hidden></label>
        </div>
        <details data-id=""><summary><b>Impostazioni per tutti</b></summary>
            <label>Giorni tra interventi <input type="number" min="1" data-k="intervallo" value="${globali.intervallo}"></label>
            <label>Criterio <select data-k="fattore">${opzioni(globali.fattore)}</select></label>
        </details>` + elenco.map((r, i) => `<details data-id="${pulito(r.id)}">
            <summary><i class="punto ${r.semaforo}"></i><b>${pulito(r.numero)} · ${pulito(r.nome)}</b><small>${quote[i] === null ? 'manuale' : Math.round(quote[i] * 100) + '%'}</small></summary>
            <label>Ultimo intervento <input type="date" max="${isoOggi()}" data-k="ultimoIntervento" value="${r.ultimoIntervento}"></label>
            <label>Giorni (vuoto = come tutti) <input type="number" min="1" data-k="intervallo" value="${r.intervallo || ''}"></label>
            <label>Criterio <select data-k="fattore">${opzioni(r.fattore, 'Come per tutti')}</select></label>
            <p class="conteggio">${oggi[i]}<br>${quote[i] === null ? 'Conteggio non attivo' : conteggi[r.id]}</p>
            <button data-fatto>${icona(IC.ok)}Fatto oggi</button>
        </details>`).join('');
    vista.querySelectorAll('details').forEach(d => {
        d.open = aperti.has(d.dataset.id);
        d.ontoggle = () => d.open ? aperti.add(d.dataset.id) : aperti.delete(d.dataset.id);
    });
}

function mostraVista() {
    const inter = location.hash === '#interventi';
    principale.hidden = inter;
    vista.hidden = !inter;
    nav.querySelectorAll('a').forEach(a => a.classList.toggle('attiva', a.hash === (inter ? '#interventi' : '#home')));
    if (inter) { disegnaInterventi(); meteoAttuale(); }
    else setTimeout(() => map.invalidateSize(), 50);
}
window.addEventListener('hashchange', mostraVista);

function scarica(nome, testo, tipo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([testo], { type: tipo }));
    a.download = nome;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function esporta(tipo) {
    if (tipo === 'json') {
        return scarica(`verde-rumo-${isoOggi()}.json`, JSON.stringify({ punti: records, tipologie: customTipologie, impostazioni: globali }), 'application/json');
    }
    const campi = ['numero', 'nome', 'tipologia', 'frazione', 'semaforo', 'ultimoIntervento', 'note', 'lat', 'lng'];
    const cella = v => `"${String(v ?? '').replace(/^[=+@]/, "'$&").replace(/"/g, '""')}"`;
    scarica(`verde-rumo-${isoOggi()}.csv`, '\ufeff' + [campi, ...records.map(r => campi.map(c => r[c]))].map(x => x.map(cella).join(';')).join('\r\n'), 'text/csv');
}
async function importa(file) {
    try {
        const dati = JSON.parse(await file.text());
        if (!Array.isArray(dati.punti)) throw new Error('non è un backup di questa app');
        if (!confirm(`Importare ${dati.punti.length} punti? Quelli con lo stesso codice vengono sovrascritti.`)) return;
        (dati.tipologie || []).forEach(t => {
            if (!getAllTipologie().some(x => x.value === t.value)) customTipologie.push(t);
        });
        saveCustomTipologie();
        syncTipologiaSelects();
        dati.punti.map(normalizeRecord).forEach(r => {
            r.id = r.id.replace(/[.#$\[\]\/]/g, '_');
            const i = records.findIndex(x => x.id === r.id);
            if (i < 0) records.push(r); else records[i] = r;
        });
        saveRecords(); renderTable(); renderMapMarkers(); disegnaInterventi();
    } catch (e) {
        alert('Importazione non riuscita: ' + e.message);
    }
}

async function cambia(id, k, v) {
    if (k === 'intervallo') v = Math.max(0, Number(v));
    if (!id) {
        globali = { ...globali, [k]: v || 30 };
        localStorage.setItem('rumo_globali', JSON.stringify(globali));
        try { await firebase.database().ref('impostazioni').set(globali); } catch (e) { console.warn(e); }
    } else {
        const r = records.find(x => x.id === id);
        r[k] = v;
        if (k === 'ultimoIntervento' && v === isoOggi()) r.semaforo = 'verde';
        saveRecords(); renderTable(); renderMapMarkers();
    }
    await aggiornaCrescita();
    disegnaInterventi();
}
vista.onchange = e => {
    if (e.target.type === 'file') return e.target.files[0] && importa(e.target.files[0]);
    cambia(e.target.closest('details').dataset.id, e.target.dataset.k, e.target.value);
};
vista.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.az) esporta(b.dataset.az);
    if ('fatto' in b.dataset) cambia(b.closest('details').dataset.id, 'ultimoIntervento', isoOggi());
};
mostraVista();

try {
    firebase.auth().onAuthStateChanged(u => u && firebase.database().ref('impostazioni').on('value', s => {
        if (s.val()) { globali = s.val(); localStorage.setItem('rumo_globali', JSON.stringify(globali)); aggiornaCrescita(); }
    }));
} catch (e) { console.warn(e); }
aggiornaCrescita();
setInterval(aggiornaCrescita, 3600000);
