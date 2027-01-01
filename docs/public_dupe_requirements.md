---
title: Submit Dupes
nav_order: 5
---

# Submit your dupes

Share your vehicles in ACF's public dupe browser, so everyone can spawn them from the ACF menu. Nothing leaves your browser until you send it yourself.

<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/cropperjs@1.5.13/dist/cropper.min.css">
<link rel="stylesheet" href="{{ '/assets/css/dupe_submitter.css' | relative_url }}?v={{ site.time | date: '%s' }}">

<div id="dupe-submitter">
  <div class="choices">
    <button type="button" id="new-pack" class="choice">
      <strong>New pack</strong>
      <span>Submit dupes that aren't in the browser yet</span>
    </button>
    <label class="choice">
      <strong>Update a pack</strong>
      <span>Select an existing pack to edit</span>
      <select id="load-pack" disabled><option value="">Loading packs...</option></select>
    </label>
  </div>

  <div id="form" hidden>
    <h2>1. Your pack</h2>
    <p>Already have a pack? Update it and add your new dupes there, unless you have a good reason to make another one.</p>
    <div class="fields">
      <label>Pack name <input id="pack-name" type="text" maxlength="15"></label>
      <label>Author <input id="author" type="text"></label>
      <label>Discord username <small>optional</small> <input id="contact" type="text"></label>
    </div>

    <h2>2. Your dupes</h2>
    <div id="dupe-list"></div>
    <button type="button" id="add-dupe" class="btn">+ Add a dupe</button>

    <h2>3. Send it in</h2>
    <p id="missing" class="note"></p>
    <div class="choices">
      <div class="choice">
        <button type="button" id="submit-github" class="btn btn-primary">Submit on GitHub</button>
        <span>Downloads a zip and opens a GitHub issue. Drag the zip into it and submit the issue.</span>
      </div>
      <div class="choice">
        <button type="button" id="generate" class="btn">Download the zip</button>
        <span>No GitHub account? Post the zip in <code>community-resources</code> on the <a href="https://discord.gg/jf4cwarPUG">ACF Discord</a>.</span>
      </div>
    </div>
    <p id="status" role="status"></p>
  </div>

  <template id="dupe-template">
    <details class="dupe" name="dupe">
      <summary>
        <span class="thumb"></span>
        <span class="heading"><strong class="title"></strong><span class="facts"></span></span>
        <span class="badge"></span>
      </summary>
      <div class="body">
        <div class="shot">
          <div class="view"></div>
          <label class="upload"><span>Choose a screenshot</span><input type="file" name="image" accept="image/*"></label>
          <small class="crop-hint">Drag the square or its corners to choose what's shown.</small>
          <button type="button" class="btn crop" hidden></button>
        </div>
        <div>
          <label class="upload"><span>Choose the dupe file</span><input type="file" name="file" accept=".txt"></label>
          <small>From <code>garrysmod/data/advdupe2</code>, up to 200 KB. Its weight and cost are measured for you.</small>
          <label>Name <input type="text" name="name"></label>
          <div class="fields">
            <label>Type <select name="type"></select></label>
            <label>Mobility <select name="mobility"></select></label>
          </div>
          <label>Short description <small class="count"></small> <small>optional, shown on the dupe's tile in game</small> <textarea name="preview" rows="2" maxlength="100"></textarea></label>
          <label>Controls <small class="count"></small> <small>optional, up to 4 short lines, only if they differ from ACF's default ones</small> <textarea name="description" rows="4" maxlength="120"></textarea></label>
          <button type="button" class="remove">Remove this dupe</button>
        </div>
      </div>
    </details>
  </template>
</div>

<!-- Scripts: Cropper, JSZip, then local submitter script -->
<script src="https://cdn.jsdelivr.net/npm/cropperjs@1.5.13/dist/cropper.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js"></script>
<script src="{{ '/assets/js/dupe_submitter.js' | relative_url }}?v={{ site.time | date: '%s' }}"></script>
