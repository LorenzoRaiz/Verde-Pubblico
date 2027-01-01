const $ = id => document.getElementById(id);
const mappa = L.map('p-mappa', { zoomControl: false }).setView([46.42, 11.05], 13);
L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 19, attribution: 'Esri, Maxar, Earthstar Geographics' }).addTo(mappa);

let io = null, cerchio = null, centra = false;

function mostraLink(id, url) {
    $(id).href = url;
    $(id).hidden = false;
}

async function carica() {
    const token = new URLSearchParams(location.search).get('id') || '';
    if (!/^[\w-]{20,}$/.test(token)) throw new Error('link');
    const res = await fetch(`${firebaseConfig.databaseURL.replace(/\/$/, '')}/condivisi/${token}.json`);
    const p = res.ok && await res.json();
    if (!p) throw new Error('link');

    $('p-nome').textContent = `${p.numero} · ${p.nome}`;
    $('p-info').textContent = `${p.tipologia} · ${p.frazione}`;
    $('p-note').textContent = p.note || '';

    const coppia = (p.googleCoords || '').match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    let punto = typeof p.lat === 'number' ? [p.lat, p.lng] : coppia && [+coppia[1], +coppia[2]];
    let linee = [];
    if (p.gpx) {
        const xml = new DOMParser().parseFromString(p.gpx, 'application/xml');
        const leggi = (nodo, tag) => [...nodo.getElementsByTagName(tag)]
            .map(x => [+x.getAttribute('lat'), +x.getAttribute('lon')]);
        linee = [...xml.getElementsByTagName('trkseg')].map(s => leggi(s, 'trkpt'))
            .concat([leggi(xml, 'rtept')]).filter(l => l.length);
    }
    if (punto && !linee.length) L.marker(punto).addTo(mappa);
    if (linee.length) {
        L.polyline(linee, { color: '#fff', weight: 10 }).addTo(mappa);
        const traccia = L.polyline(linee, { color: '#1a73e8', weight: 6 }).addTo(mappa);
        const inizio = linee[0][0], fine = linee.at(-1).at(-1);
        const segno = (dove, testo, classe) => L.marker(dove, {
            icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<span class="capo ${classe}">${testo}</span>` })
        }).addTo(mappa);
        if (mappa.distance(inizio, fine) < 15) {
            segno(inizio, 'Inizio e fine', 'via');
        } else {
            segno(inizio, 'Inizio', 'via');
            segno(fine, 'Fine', 'arrivo');
        }
        mappa.fitBounds(traccia.getBounds(), { paddingTopLeft: [50, Math.min(300, innerHeight * .4)], paddingBottomRight: [50, 140] });
        punto = inizio;
    } else if (punto) {
        mappa.setView(punto, 17);
    }
    if (punto) mostraLink('p-naviga', `https://www.google.com/maps/dir/?api=1&destination=${punto[0]},${punto[1]}`);
    if (/^https?:\/\//i.test(p.gpxLink || '')) mostraLink('p-link', p.gpxLink);
}

if (navigator.geolocation) {
    navigator.geolocation.watchPosition(pos => {
        const qui = [pos.coords.latitude, pos.coords.longitude];
        if (!io) {
            cerchio = L.circle(qui, { radius: pos.coords.accuracy, weight: 1 }).addTo(mappa);
            io = L.circleMarker(qui, { radius: 8, color: '#fff', fillColor: '#2563eb', fillOpacity: 1 }).addTo(mappa);
        }
        io.setLatLng(qui);
        cerchio.setLatLng(qui).setRadius(pos.coords.accuracy);
        $('p-gps').textContent = `Precisione GPS: circa ${Math.round(pos.coords.accuracy)} m`;
        if (centra) { mappa.setView(qui, 17); centra = false; }
    }, () => $('p-gps').textContent = 'Posizione non disponibile: consenti l’accesso al GPS.', { enableHighAccuracy: true });
}
$('p-io').onclick = () => io ? mappa.setView(io.getLatLng(), 17) : centra = true;

carica().catch(() => $('p-nome').textContent = 'Link non valido o non più attivo.');
