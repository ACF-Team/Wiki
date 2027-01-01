/**
 * Public dupe submission page, docs/public_dupe_requirements.md.
 * Builds a ZIP containing pack.json, cropped 256x256 JPEG
 * screenshots, and the raw dupe files.
 */

/**
 * DISCLAIMER: This tool was vibe coded. I reviewed and tested it myself of course.
 * This operates entirely in your browser and nothing is stored on a server.
 * In any case I review the output before adding it to the addon.
*/
document.addEventListener('DOMContentLoaded', () => {
  // ---- Config -------------------------------------------------------------
  const TYPES = ['MBT', 'LT', 'AA', 'APC', 'ATGM', 'IFV', 'Light Tank', 'SPG', 'Transport', 'Fighter'];
  const MOBILITIES = ['Tracked', 'Wheeled', 'Aircraft', 'Other'];
  const CROP_SIZE = 256;
  const JPEG_QUALITY = 0.85;
  const MAX_DUPE_BYTES = 200 * 1024;
  const PACKS_API = 'https://api.github.com/repos/ACF-Team/ACF-3/contents/data_static/acf_public_dupes?ref=dev';
  const PACKS_RAW = 'https://raw.githubusercontent.com/ACF-Team/ACF-3/dev';
  const NEW_ISSUE = 'https://github.com/ACF-Team/ACF-3/issues/new';
  const ISSUE_TEXT = 'Replace this line by dragging the downloaded zip in here. Once the upload is done, submit the issue.\n\n' +
    'A pull request with your dupes is opened for you within a few minutes, or you get a reply if something is wrong. ' +
    'Your GitHub name is saved with the pack, so that only you can update it this way.';

  // ---- Elements and state -------------------------------------------------
  const byId = (id) => document.getElementById(id);
  const newPackBtn = byId('new-pack');
  const packSelect = byId('load-pack');
  const packNameInput = byId('pack-name');
  const authorInput = byId('author');
  const contactInput = byId('contact');
  const dupeList = byId('dupe-list');
  const missingEl = byId('missing');
  const statusEl = byId('status');
  const sendBtns = [byId('submit-github'), byId('generate')];

  let packs = [];        // The published packs
  let loadedPack = null; // The one being updated, null for a new pack
  let dupes = [];        // What createDupe returned for every dupe in the list
  let edited = false;    // Whether leaving or starting over would throw something away

  const setStatus = (message) => { statusEl.textContent = message; };

  // ---- String helpers -----------------------------------------------------
  const stripControl = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const flatten = (s) => stripControl(s).replace(/\r?\n/g, ' ').trim();      // single-line fields
  const multiline = (s) => stripControl(s).replace(/\r\n?/g, '\n').trim();   // descriptions

  // Filesystem-safe slug used for pack ids, paths, and filenames.
  const pathSafe = (s) =>
    flatten(s)
      .toLowerCase()
      .replace(/['"`]/g, '')
      .replace(/\s+/g, '_')
      .replace(/[^a-z0-9_-]/g, '')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '');

  // ---- One dupe -----------------------------------------------------------
  // Pass a published dupe to fill it in. The zip leaves out kept files, the repo's copies stay in place
  function createDupe(published) {
    const el = byId('dupe-template').content.firstElementChild.cloneNode(true);
    const q = (selector) => el.querySelector(selector);
    const field = (name) => q(`[name="${name}"]`);
    const view = q('.view');
    const dupe = { el, path: published?.path, image: null, file: null };

    let keepImage = Boolean(published);
    let keepFile = Boolean(published);
    let cropper = null;
    let source = null;   // The chosen screenshot's URL
    let cropData = null; // Where the square was, for adjusting it later

    const fillSelect = (name, options, value) => {
      const all = value && !options.includes(value) ? [...options, value] : options;
      field(name).replaceChildren(new Option('Choose...', ''), ...all.map((o) => new Option(o)));
      field(name).value = value || '';
    };
    const setThumb = (url) => { q('.thumb').style.backgroundImage = url ? `url("${url}")` : ''; };
    const label = (name, text) => { field(name).previousElementSibling.textContent = text; };

    fillSelect('type', TYPES, published?.type);
    fillSelect('mobility', MOBILITIES, published?.mobility);

    dupe.read = () => ({
      name: flatten(field('name').value),
      type: field('type').value,
      mobility: field('mobility').value,
      description: multiline(field('description').value),
      preview: multiline(field('preview').value),
    });

    dupe.missing = () => [
      !keepFile && !dupe.file && 'dupe file',
      !keepImage && !dupe.image && 'screenshot',
      !field('name').value.trim() && 'name',
      !field('type').value && 'type',
      !field('mobility').value && 'mobility',
    ].filter(Boolean);

    dupe.title = () => field('name').value.trim() || 'New dupe';

    dupe.refresh = () => {
      const data = dupe.read();
      const changed = !published || !keepImage || !keepFile || JSON.stringify(data) !== dupe.original;
      const measured = keepFile && published.measured; // A replaced file gets measured again
      const state = dupe.missing().length ? 'incomplete' : !published ? 'new' : changed ? 'changed' : '';

      q('.title').textContent = dupe.title();
      q('.facts').textContent = [data.type, data.mobility, measured && `${(measured.weight / 1000).toFixed(1)} t`,
        measured && `${Math.round(measured.cost)} points`].filter(Boolean).join(' · ');
      q('.badge').textContent = state && state[0].toUpperCase() + state.slice(1);
      q('.badge').className = `badge ${state}`;
      el.querySelectorAll('textarea').forEach((box) => { box.parentElement.querySelector('.count').textContent = `${box.value.length} / ${box.maxLength}`; });
    };

    const saveCrop = () => cropper.getCroppedCanvas({ width: CROP_SIZE, height: CROP_SIZE }).toBlob((blob) => {
      dupe.image = blob;
      setThumb(URL.createObjectURL(blob));
      refresh();
    }, 'image/jpeg', JPEG_QUALITY);

    const setCropping = (cropping) => {
      q('.body').classList.toggle('cropping', cropping);
      q('.crop').textContent = cropping ? 'Done' : 'Adjust the crop';
    };

    const startCrop = () => {
      const img = new Image();
      view.replaceChildren(img);
      img.onload = () => {
        setCropping(true);
        q('.crop').hidden = false;
        label('image', 'Replace the screenshot');
        cropper = new Cropper(img, { aspectRatio: 1, viewMode: 1, autoCropArea: 1, zoomable: false, background: false, responsive: false, data: cropData, ready: saveCrop, cropend: saveCrop });
      };
      img.onerror = () => {
        view.replaceChildren();
        q('.crop').hidden = true;
        label('image', "That isn't an image, choose another");
      };
      img.src = source;
    };

    const finishCrop = () => {
      if (!cropper) return;
      const result = cropper.getCroppedCanvas({ width: CROP_SIZE, height: CROP_SIZE });
      cropData = cropper.getData();
      cropper.destroy();
      cropper = null;
      view.replaceChildren(result);
      setCropping(false);
    };

    // Cropper's own resizing zooms the picture, so take the square off, refit the picture and put the square back
    const resizeCrop = () => {
      if (!cropper?.ready) return;
      const data = cropper.getData();
      cropper.clear();
      cropper.render();
      cropper.crop();
      cropper.setData(data);
    };

    window.addEventListener('resize', resizeCrop);
    field('image').addEventListener('change', () => {
      const file = field('image').files[0];
      if (!file) return;

      source = URL.createObjectURL(file);
      cropData = null;
      dupe.image = null;
      keepImage = false;
      setThumb('');
      startCrop();
      refresh();
    });
    q('.crop').addEventListener('click', () => (cropper ? finishCrop() : startCrop()));
    el.addEventListener('toggle', () => { if (!el.open) finishCrop(); });

    field('file').addEventListener('change', () => {
      const file = field('file').files[0];
      if (!file) return;

      const tooBig = file.size > MAX_DUPE_BYTES;
      keepFile = false;
      dupe.file = tooBig ? null : file;
      label('file', tooBig ? `${file.name} is ${Math.ceil(file.size / 1024)} KB, choose one up to 200 KB` : file.name);
      refresh();
    });

    q('.remove').addEventListener('click', () => {
      if (published && !confirm(`Remove ${dupe.title()} from the pack?`)) return;
      dupes = dupes.filter((other) => other !== dupe);
      el.remove();
      edited = true;
      refresh();
    });

    if (published) {
      for (const name of ['name', 'description', 'preview']) field(name).value = published[name] || '';

      const img = new Image();
      img.src = `${PACKS_RAW}/materials/acf_public_dupes/${loadedPack.packid}/${published.path}.jpg`;
      view.append(img);
      setThumb(img.src);
      label('image', 'Replace the screenshot');
      label('file', 'Replace the dupe file');
      dupe.original = JSON.stringify(dupe.read());
    }

    dupes.push(dupe);
    dupeList.append(el);
    return dupe;
  }

  // ---- The whole form -----------------------------------------------------
  function refresh() {
    dupes.forEach((dupe) => dupe.refresh());

    const missing = [
      !packNameInput.value.trim() && 'a pack name',
      !authorInput.value.trim() && 'an author',
      !dupes.length && 'at least one dupe',
      ...dupes.map((dupe) => dupe.missing().length && `${dupe.title()}: ${dupe.missing().join(', ')}`),
    ].filter(Boolean);

    missingEl.hidden = !missing.length;
    missingEl.innerText = `Still needed:\n${missing.join('\n')}`;
    sendBtns.forEach((button) => { button.disabled = missing.length > 0; });
  }

  // Starts over with a published pack, or an empty one
  function start(pack) {
    if (edited && !confirm('This replaces everything you entered. Continue?')) {
      packSelect.value = loadedPack ? packs.indexOf(loadedPack) : '';
      return;
    }

    loadedPack = pack;
    packNameInput.value = pack?.name || '';
    authorInput.value = pack?.author || '';
    contactInput.value = pack?.contact || '';
    packSelect.value = pack ? packs.indexOf(pack) : '';
    newPackBtn.classList.toggle('chosen', !pack);
    packSelect.parentElement.classList.toggle('chosen', Boolean(pack));

    dupes = [];
    dupeList.replaceChildren();
    (pack ? pack.dupes : [undefined]).forEach((dupe) => createDupe(dupe));
    if (dupes.length === 1) dupes[0].el.open = true;

    edited = false;
    byId('form').hidden = false;
    setStatus('');
    refresh();
  }

  async function listPacks() {
    const getJson = async (url) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      return res.json();
    };

    try {
      const folders = (await getJson(PACKS_API)).filter((entry) => entry.type === 'dir');
      packs = await Promise.all(folders.map((f) => getJson(`${PACKS_RAW}/data_static/acf_public_dupes/${f.name}/pack.json`)));
      packSelect.replaceChildren(new Option('Choose your pack...', ''), ...packs.map((pack, i) => new Option(`${pack.name} by ${pack.author}`, i)));
      packSelect.disabled = false;
    } catch (err) {
      console.error('Failed to list the published packs', err);
      packSelect.replaceChildren(new Option("Can't reach GitHub, try again later", ''));
    }
  }

  // ---- ZIP generation -----------------------------------------------------
  async function downloadZip() {
    const packName = flatten(packNameInput.value);
    const packId = loadedPack?.packid || pathSafe(packName) || 'pack';
    const zip = new JSZip();

    const rows = dupes.map((dupe, i) => {
      const data = dupe.read();
      const path = dupe.path || pathSafe(data.name) || `${packId}_dupe${i + 1}`;
      if (dupe.image) zip.file(`images/${path}.jpg`, dupe.image);
      if (dupe.file) zip.file(`dupes/${path}.txt`, dupe.file);
      return { path, ...data };
    });

    const pack = { packid: packId, name: packName, author: flatten(authorInput.value), contact: flatten(contactInput.value), dupes: rows };
    if (loadedPack) pack.removed = loadedPack.dupes.map((d) => d.path).filter((path) => !rows.some((row) => row.path === path));
    zip.file('pack.json', JSON.stringify(pack, null, '\t') + '\n');

    const url = URL.createObjectURL(await zip.generateAsync({ type: 'blob' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${packId}_submission.zip`;
    link.click();
    URL.revokeObjectURL(url);

    edited = false;
    return link.download;
  }

  // ---- Wire up ------------------------------------------------------------
  newPackBtn.addEventListener('click', () => start(null));
  packSelect.addEventListener('change', () => { if (packSelect.value) start(packs[packSelect.value]); });
  byId('add-dupe').addEventListener('click', () => {
    createDupe().el.open = true;
    refresh();
  });

  byId('generate').addEventListener('click', async () => {
    setStatus(`Downloaded ${await downloadZip()}. Post it in community-resources on Discord.`);
  });
  byId('submit-github').addEventListener('click', async () => {
    // ACF-3's dupe-submission.yml looks for this title
    const issue = new URLSearchParams({ title: `[Dupe Submission] ${packNameInput.value.trim()}`, body: ISSUE_TEXT });
    window.open(`${NEW_ISSUE}?${issue}`, '_blank', 'noopener');
    setStatus(`Downloaded ${await downloadZip()}. Now drag it into the GitHub issue that opened, then submit the issue.`);
  });

  byId('form').addEventListener('input', () => {
    edited = true;
    setStatus('');
    refresh();
  });
  window.addEventListener('beforeunload', (e) => { if (edited) e.preventDefault(); });

  listPacks();
});
