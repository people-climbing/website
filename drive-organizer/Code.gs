/**
 * pplclimb.ing Google Drive Folder Setup, Routing & Naming Enforcer
 *
 * Run functions from the script.google.com toolbar dropdown:
 *   1. setupDrive()      - Idempotently creates the `pplclimbing/` tree + _NAMING_GUIDE.txt
 *   2. dryRunEnforce()   - Logs what enforceDrive() would rename or move without changing files
 *   3. enforceDrive()    - Normalizes names, enforces folder prefixes/dates, routes 00_inbox/
 *   4. installTrigger()  - Runs enforceDrive() automatically every 15 minutes
 *   5. removeTriggers()  - Removes all enforceDrive() time triggers
 */

const CONFIG = {
  rootFolderName: "pplclimbing",
  inboxFolderName: "00_inbox",
  needsNamingFolderName: "_needs-naming",
  guideFileName: "_NAMING_GUIDE.txt",
  triggerIntervalMinutes: 15,

  // Known garment slugs & shorthand aliases for 00_inbox/ routing and canonicalization
  defaultApparelSlugs: ["ppl-viz", "find-your-own-line", "take-it-all-in"],
  slugAliases: {
    pplviz: "ppl-viz",
    fyol: "find-your-own-line",
    takeit: "take-it-all-in",
    "take-it": "take-it-all-in",
  },

  apparelStages: ["working", "print-ready", "mockups"],
  stageTokenByFolder: {
    working: "working",
    "print-ready": "print",
    mockups: "mockup",
  },

  // Generic camera / OS filenames that should be quarantined in _needs-naming/ if dropped in inbox
  genericStemPatterns: [
    /^img[-_ ]?\d+$/i,
    /^vid[-_ ]?\d+$/i,
    /^mov[-_ ]?\d+$/i,
    /^pxl[-_ ]?\d+/i,
    /^dji[-_ ]?\d+/i,
    /^dsc[-_ ]?\d+$/i,
    /^gh\d+$/i,
    /^screen[-_ ]?shot/i,
    /^screenshot/i,
    /^screen[-_ ]?recording/i,
    /^untitled/i,
    /^new[-_ ]?document/i,
    /^image\d*$/i,
    /^photo\d*$/i,
    /^video\d*$/i,
    /^clip\d*$/i,
    /^final\d*$/i,
  ],

  sourceDesignExts: new Set([
    "psd",
    "psb",
    "ai",
    "afdesign",
    "afphoto",
    "fig",
    "clip",
    "procreate",
    "xcf",
  ]),
  printCandidateExts: new Set(["pdf", "tif", "tiff"]),
  fontExts: new Set(["ttf", "otf", "woff", "woff2"]),
  model3dExts: new Set(["glb", "gltf", "blend", "obj", "fbx"]),
  videoProjectExts: new Set(["prproj", "drp", "aep", "fcpxml"]),
  videoMediaExts: new Set(["mp4", "mov", "mkv", "webm", "m4v"]),
};

const NAMING_GUIDE_TEXT = `pplclimb.ing Google Drive Naming & Filing Guide
================================================

General rules (enforced automatically every ${CONFIG.triggerIntervalMinutes} minutes):
- Use lowercase only
- Use hyphens (-) inside multi-word names
- Use underscores (_) between metadata sections
- Zero-pad versions as _v01, _v02, etc. (never "final", "final2", or spaces)

1. Apparel (02_apparel/<slug>/):
   Format: <slug>_<placement>_<stage>_v<NN>.<ext>
   Stages: working | print | mockup
   Examples:
     ppl-viz_back_working_v03.psd
     ppl-viz_back_print_v03.png
     ppl-viz_front_mockup_flat.png

2. Video & Photo (03_video/, 04_photo/):
   Format: <YYYY-MM-DD>_<project-or-spot>_<clip-or-cut>.<ext>
   Examples:
     2026-12-14_mic-check_raw-01.mov
     2026-12-14_mic-check_master.mp4
     2026-12-14_red-rocks_lookbook-01.jpg

3. Brand & 3D (01_brand/):
   Format: <asset>_<variant>_v<NN>.<ext>
   Examples:
     ppl-trio_logo_v01.svg
     coke-can_model_v02.glb

Inbox auto-routing (00_inbox/):
- Include the garment slug + stage (or drop a .psd/.ai/.procreate with the slug)
  and it will be moved into 02_apparel/<slug>/<stage>/ automatically.
- Fonts (.ttf/.otf/.woff2), 3D models (.glb/.gltf/.blend), and video project files
  route automatically when clearly named.
- Generic names like IMG_4821.jpg or untitled.png go to 00_inbox/_needs-naming/
  until renamed.
`;

function setupDrive() {
  const root = ensureRootTree_(false);
  Logger.log("Drive tree ready under: " + root.getName());
}

function dryRunEnforce() {
  runEnforcement_(true);
}

function enforceDrive() {
  runEnforcement_(false);
}

function installTrigger() {
  removeTriggers();
  ScriptApp.newTrigger("enforceDrive")
    .timeBased()
    .everyMinutes(CONFIG.triggerIntervalMinutes)
    .create();
  Logger.log(
    "Installed trigger for enforceDrive() every " +
      CONFIG.triggerIntervalMinutes +
      " minutes."
  );
}

function removeTriggers() {
  const triggers = ScriptApp.getProjectTriggers();
  let removed = 0;
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "enforceDrive") {
      ScriptApp.deleteTrigger(triggers[i]);
      removed++;
    }
  }
  Logger.log("Removed " + removed + " enforceDrive() trigger(s).");
}

function runEnforcement_(dryRun) {
  const stats = {
    dryRun: dryRun,
    renamed: 0,
    moved: 0,
    quarantined: 0,
    unchanged: 0,
  };

  const root = getOrCreateChildFolder_(DriveApp.getRootFolder(), CONFIG.rootFolderName, dryRun);
  if (!root) {
    Logger.log("[dry-run] Root folder '" + CONFIG.rootFolderName + "' does not exist yet. Run setupDrive() first.");
    return stats;
  }

  ensureRootTree_(dryRun);

  const apparelFolder = getChildFolderByName_(root, "02_apparel");
  const knownSlugs = discoverApparelSlugs_(apparelFolder);

  // 1. Normalize folder names under 02_apparel/ and ensure working/print-ready/mockups exist
  if (apparelFolder) {
    normalizeApparelFolders_(apparelFolder, dryRun);
  }

  // 2. Enforce naming conventions across managed folders (excluding 00_inbox/)
  const managedTopFolders = [
    "01_brand",
    "02_apparel",
    "03_video",
    "04_photo",
    "05_social-and-promo",
    "06_admin",
  ];
  for (let i = 0; i < managedTopFolders.length; i++) {
    const folder = getChildFolderByName_(root, managedTopFolders[i]);
    if (folder) {
      enforceFolderTree_(folder, [managedTopFolders[i]], knownSlugs, dryRun, stats);
    }
  }

  // 3. Process 00_inbox/ files (leaving _needs-naming/ untouched until user renames & drags out)
  const inbox = getChildFolderByName_(root, CONFIG.inboxFolderName);
  if (inbox) {
    processInbox_(root, inbox, knownSlugs, dryRun, stats);
  }

  Logger.log(
    (dryRun ? "[DRY RUN] " : "") +
      "Summary: renamed=" +
      stats.renamed +
      ", moved=" +
      stats.moved +
      ", quarantined=" +
      stats.quarantined +
      ", unchanged=" +
      stats.unchanged
  );
  return stats;
}

function ensureRootTree_(dryRun) {
  const root = getOrCreateChildFolder_(
    DriveApp.getRootFolder(),
    CONFIG.rootFolderName,
    dryRun
  );
  if (!root) return null;

  const tree = [
    ["00_inbox", "_needs-naming"],
    ["01_brand", "logos"],
    ["01_brand", "typography"],
    ["01_brand", "palettes-and-textures"],
    ["01_brand", "3d-models"],
    ["02_apparel", "_ideas-and-wip"],
    ["02_apparel", "_archive"],
    ["03_video", "01_raw-footage"],
    ["03_video", "02_projects"],
    ["03_video", "03_exports"],
    ["04_photo", "lookbooks"],
    ["04_photo", "bts-and-climbing"],
    ["05_social-and-promo"],
    ["06_admin"],
  ];

  for (let i = 0; i < CONFIG.defaultApparelSlugs.length; i++) {
    const slug = CONFIG.defaultApparelSlugs[i];
    for (let s = 0; s < CONFIG.apparelStages.length; s++) {
      tree.push(["02_apparel", slug, CONFIG.apparelStages[s]]);
    }
  }

  for (let i = 0; i < tree.length; i++) {
    ensurePath_(root, tree[i], dryRun);
  }

  ensureGuideFile_(root, dryRun);
  return root;
}

function ensureGuideFile_(root, dryRun) {
  const existing = root.getFilesByName(CONFIG.guideFileName);
  if (existing.hasNext()) {
    const file = existing.next();
    if (file.getBlob().getDataAsString() !== NAMING_GUIDE_TEXT && !dryRun) {
      file.setContent(NAMING_GUIDE_TEXT);
    }
    return;
  }
  if (!dryRun) {
    root.createFile(CONFIG.guideFileName, NAMING_GUIDE_TEXT, MimeType.PLAIN_TEXT);
  } else {
    Logger.log("[dry-run] Would create " + CONFIG.guideFileName);
  }
}

function discoverApparelSlugs_(apparelFolder) {
  const set = new Set(CONFIG.defaultApparelSlugs);
  if (!apparelFolder) return Array.from(set);

  const children = apparelFolder.getFolders();
  while (children.hasNext()) {
    const sub = children.next();
    const name = normalizeSegment_(sub.getName());
    if (name && !name.startsWith("_")) {
      set.add(canonicalizeSlug_(name));
    }
  }
  return Array.from(set).sort(function (a, b) {
    return b.length - a.length;
  });
}

function normalizeApparelFolders_(apparelFolder, dryRun) {
  const children = apparelFolder.getFolders();
  while (children.hasNext()) {
    const sub = children.next();
    const rawName = sub.getName();
    if (rawName === "_ideas-and-wip" || rawName === "_archive") continue;

    const normalized = canonicalizeSlug_(normalizeSegment_(rawName));
    if (normalized && normalized !== rawName) {
      if (dryRun) {
        Logger.log("[dry-run] Rename apparel folder '" + rawName + "' -> '" + normalized + "'");
      } else {
        sub.setName(normalized);
      }
    }

    for (let s = 0; s < CONFIG.apparelStages.length; s++) {
      getOrCreateChildFolder_(sub, CONFIG.apparelStages[s], dryRun);
    }
  }
}

function enforceFolderTree_(folder, pathSegments, knownSlugs, dryRun, stats) {
  const files = folder.getFiles();
  while (files.hasNext()) {
    const file = files.next();
    const originalName = file.getName();
    if (originalName === CONFIG.guideFileName) continue;

    const targetName = buildTargetNameForPath_(file, pathSegments, knownSlugs);
    if (targetName !== originalName) {
      const safeName = resolveUniqueName_(folder, targetName, file.getId());
      if (safeName !== originalName) {
        if (dryRun) {
          Logger.log(
            "[dry-run] Rename " +
              pathSegments.join("/") +
              "/" +
              originalName +
              " -> " +
              safeName
          );
        } else {
          file.setName(safeName);
        }
        stats.renamed++;
        continue;
      }
    }
    stats.unchanged++;
  }

  const subfolders = folder.getFolders();
  while (subfolders.hasNext()) {
    const sub = subfolders.next();
    enforceFolderTree_(
      sub,
      pathSegments.concat([sub.getName()]),
      knownSlugs,
      dryRun,
      stats
    );
  }
}

function processInbox_(root, inbox, knownSlugs, dryRun, stats) {
  const needsNaming = getOrCreateChildFolder_(
    inbox,
    CONFIG.needsNamingFolderName,
    dryRun
  );

  const files = inbox.getFiles();
  while (files.hasNext()) {
    const file = files.next();
    const originalName = file.getName();
    const parts = splitNameAndExt_(originalName, file.getMimeType());
    const cleanStem = normalizeStem_(parts.stem);
    const ext = parts.ext;

    // 1. Generic camera/OS filenames go straight to _needs-naming/ with normalized name
    if (isGenericStem_(cleanStem)) {
      const flaggedName = joinNameAndExt_(cleanStem || "unnamed", ext);
      moveAndRenameFile_(
        file,
        inbox,
        needsNaming,
        flaggedName,
        "00_inbox/" + CONFIG.needsNamingFolderName,
        dryRun,
        stats,
        true
      );
      continue;
    }

    // 2. Match garment slug + stage
    const matchedSlug = detectSlug_(cleanStem, knownSlugs);
    if (matchedSlug) {
      const stageFolder = detectApparelStage_(cleanStem, ext);
      if (stageFolder) {
        const targetPath = ["02_apparel", matchedSlug, stageFolder];
        const targetFolder = ensurePath_(root, targetPath, dryRun);
        const stagedName = buildTargetNameForParts_(
          cleanStem,
          ext,
          targetPath,
          file.getDateCreated(),
          knownSlugs
        );
        moveAndRenameFile_(
          file,
          inbox,
          targetFolder,
          stagedName,
          targetPath.join("/"),
          dryRun,
          stats,
          false
        );
        continue;
      }
    }

    // 3. Match unambiguous media/asset types
    let autoPath = null;
    if (CONFIG.fontExts.has(ext)) {
      autoPath = ["01_brand", "typography"];
    } else if (CONFIG.model3dExts.has(ext)) {
      autoPath = ["01_brand", "3d-models"];
    } else if (CONFIG.videoProjectExts.has(ext)) {
      autoPath = ["03_video", "02_projects"];
    } else if (CONFIG.videoMediaExts.has(ext)) {
      if (hasAnyToken_(cleanStem, ["master", "export", "final", "reel", "edit", "cut"])) {
        autoPath = ["03_video", "03_exports"];
      } else if (hasAnyToken_(cleanStem, ["raw", "clip", "broll"])) {
        autoPath = ["03_video", "01_raw-footage"];
      }
    }

    if (autoPath) {
      const targetFolder = ensurePath_(root, autoPath, dryRun);
      const formattedName = buildTargetNameForParts_(
        cleanStem,
        ext,
        autoPath,
        file.getDateCreated(),
        knownSlugs
      );
      moveAndRenameFile_(
        file,
        inbox,
        targetFolder,
        formattedName,
        autoPath.join("/"),
        dryRun,
        stats,
        false
      );
      continue;
    }

    // 4. Anything ambiguous stays in _needs-naming/ for human review
    const normalizedOnly = joinNameAndExt_(cleanStem || "unnamed", ext);
    moveAndRenameFile_(
      file,
      inbox,
      needsNaming,
      normalizedOnly,
      "00_inbox/" + CONFIG.needsNamingFolderName,
      dryRun,
      stats,
      true
    );
  }
}

function buildTargetNameForPath_(file, pathSegments, knownSlugs) {
  const parts = splitNameAndExt_(file.getName(), file.getMimeType());
  const cleanStem = normalizeStem_(parts.stem) || "unnamed";
  return buildTargetNameForParts_(
    cleanStem,
    parts.ext,
    pathSegments,
    file.getDateCreated(),
    knownSlugs
  );
}

function buildTargetNameForParts_(cleanStem, ext, pathSegments, createdAt, knownSlugs) {
  let stem = normalizeVersionTokens_(cleanStem);
  const top = pathSegments[0];

  if (top === "02_apparel" && pathSegments.length >= 3) {
    const slug = canonicalizeSlug_(normalizeSegment_(pathSegments[1]));
    const stageFolder = pathSegments[2];
    const stageToken = CONFIG.stageTokenByFolder[stageFolder];

    if (slug && !slug.startsWith("_")) {
      stem = canonicalizeSlugPrefix_(stem, slug, knownSlugs);
      if (stageToken && !hasToken_(stem, stageToken)) {
        stem = insertBeforeVersion_(stem, stageToken);
      }
    }
  } else if (top === "03_video" || top === "04_photo") {
    stem = ensureDatePrefix_(stem, createdAt);
  }

  return joinNameAndExt_(stem, ext);
}

function moveAndRenameFile_(
  file,
  sourceFolder,
  targetFolder,
  desiredName,
  targetLabel,
  dryRun,
  stats,
  isQuarantine
) {
  const originalName = file.getName();
  const safeName = targetFolder
    ? resolveUniqueName_(targetFolder, desiredName, file.getId())
    : desiredName;

  if (dryRun) {
    Logger.log(
      "[dry-run] Move 00_inbox/" +
        originalName +
        " -> " +
        targetLabel +
        "/" +
        safeName
    );
  } else {
    if (safeName !== originalName) {
      file.setName(safeName);
    }
    if (targetFolder && targetFolder.getId() !== sourceFolder.getId()) {
      file.moveTo(targetFolder);
    }
  }

  if (safeName !== originalName) stats.renamed++;
  if (isQuarantine) {
    stats.quarantined++;
  } else {
    stats.moved++;
  }
}

function splitNameAndExt_(filename, mimeType) {
  // Native Google Docs / Sheets / Slides have no meaningful extension in filename
  if (mimeType && mimeType.indexOf("application/vnd.google-apps.") === 0) {
    return { stem: filename, ext: "" };
  }
  const dotIdx = filename.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === filename.length - 1) {
    return { stem: filename, ext: "" };
  }
  return {
    stem: filename.slice(0, dotIdx),
    ext: filename.slice(dotIdx + 1).toLowerCase(),
  };
}

function joinNameAndExt_(stem, ext) {
  return ext ? stem + "." + ext : stem;
}

function normalizeStem_(rawStem) {
  let s = String(rawStem || "").trim();
  while (/^copy of\s+/i.test(s)) {
    s = s.replace(/^copy of\s+/i, "");
  }
  s = s
    .toLowerCase()
    .replace(/&/g, "-and-")
    .replace(/[\s/]+/g, "-")
    .replace(/[^a-z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/_+/g, "_")
    .replace(/[-_]+$/g, "")
    .replace(/^[-_]+/g, "")
    .replace(/-_/g, "_")
    .replace(/_-/g, "_");
  return s;
}

function normalizeSegment_(raw) {
  return normalizeStem_(raw);
}

function normalizeVersionTokens_(stem) {
  // Zero-pad single digit version markers: _v1 -> _v01, -v2 -> _v02
  return stem.replace(/(?:^|[_-])v(\d)(?=$|[_-])/g, function (_, digit) {
    return "_v0" + digit;
  });
}

function canonicalizeSlug_(slug) {
  return CONFIG.slugAliases[slug] || slug;
}

function canonicalizeSlugPrefix_(stem, slug, knownSlugs) {
  if (stem === slug || stem.indexOf(slug + "_") === 0) return stem;
  if (stem.indexOf(slug + "-") === 0) {
    return slug + "_" + stem.slice(slug.length + 1);
  }

  // Replace alias prefixes (e.g. fyol_back -> find-your-own-line_back)
  const aliases = Object.keys(CONFIG.slugAliases);
  for (let i = 0; i < aliases.length; i++) {
    const alias = aliases[i];
    if (CONFIG.slugAliases[alias] === slug) {
      if (stem === alias) return slug;
      if (stem.indexOf(alias + "_") === 0 || stem.indexOf(alias + "-") === 0) {
        return slug + "_" + stem.slice(alias.length + 1);
      }
    }
  }

  // Avoid prepending if another known slug was explicitly skipped; here folder context wins
  void knownSlugs;
  return slug + "_" + stem;
}

function insertBeforeVersion_(stem, token) {
  const match = stem.match(/^(.*?)(_v\d{2,})$/);
  if (match) {
    return match[1] + "_" + token + match[2];
  }
  return stem + "_" + token;
}

function ensureDatePrefix_(stem, createdAt) {
  // Already ISO YYYY-MM-DD_...
  if (/^\d{4}-\d{2}-\d{2}(?:_|$)/.test(stem)) {
    return stem;
  }
  // Convert YYYYMMDD_... or YYYY-MM-DD-...
  const compact = stem.match(/^(\d{4})(\d{2})(\d{2})[_-]?(.*)$/);
  if (compact) {
    const rest = compact[4] ? "_" + compact[4] : "";
    return compact[1] + "-" + compact[2] + "-" + compact[3] + rest;
  }
  const tz = Session.getScriptTimeZone() || "America/Chicago";
  const datePrefix = Utilities.formatDate(createdAt || new Date(), tz, "yyyy-MM-dd");
  return datePrefix + "_" + stem;
}

function detectSlug_(stem, knownSlugs) {
  const aliases = Object.keys(CONFIG.slugAliases).sort(function (a, b) {
    return b.length - a.length;
  });
  for (let i = 0; i < aliases.length; i++) {
    const alias = aliases[i];
    if (
      stem === alias ||
      stem.indexOf(alias + "_") === 0 ||
      stem.indexOf(alias + "-") === 0
    ) {
      return CONFIG.slugAliases[alias];
    }
  }
  for (let i = 0; i < knownSlugs.length; i++) {
    const slug = knownSlugs[i];
    if (matchesBoundaryToken_(stem, slug)) {
      return slug;
    }
  }
  return null;
}

function detectApparelStage_(stem, ext) {
  if (
    CONFIG.sourceDesignExts.has(ext) ||
    hasAnyToken_(stem, ["working", "wip", "src", "source"])
  ) {
    return "working";
  }
  if (hasAnyToken_(stem, ["mockup", "mock", "flat", "ghost", "sample"])) {
    return "mockups";
  }
  if (
    CONFIG.printCandidateExts.has(ext) ||
    hasAnyToken_(stem, ["print", "printfile", "print-ready"])
  ) {
    return "print-ready";
  }
  return null;
}

function isGenericStem_(stem) {
  if (!stem) return true;
  for (let i = 0; i < CONFIG.genericStemPatterns.length; i++) {
    if (CONFIG.genericStemPatterns[i].test(stem)) return true;
  }
  return false;
}

function escapeRegex_(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesBoundaryToken_(stem, token) {
  const re = new RegExp("(?:^|[_-])" + escapeRegex_(token) + "(?=$|[_-])");
  return re.test(stem);
}

function hasToken_(stem, token) {
  return matchesBoundaryToken_(stem, token);
}

function hasAnyToken_(stem, tokens) {
  for (let i = 0; i < tokens.length; i++) {
    if (matchesBoundaryToken_(stem, tokens[i])) return true;
  }
  return false;
}

function resolveUniqueName_(folder, desiredName, selfFileId) {
  if (!folder) return desiredName;
  const conflict = hasNameConflict_(folder, desiredName, selfFileId);
  if (!conflict) return desiredName;

  const dotIdx = desiredName.lastIndexOf(".");
  const stem = dotIdx > 0 ? desiredName.slice(0, dotIdx) : desiredName;
  const ext = dotIdx > 0 ? desiredName.slice(dotIdx + 1) : "";

  const versionMatch = stem.match(/^(.*?)_v(\d{2,})$/);
  const baseStem = versionMatch ? versionMatch[1] : stem;
  let versionNum = versionMatch ? parseInt(versionMatch[2], 10) + 1 : 2;

  while (versionNum < 100) {
    const padded = versionNum < 10 ? "0" + versionNum : String(versionNum);
    const candidate = joinNameAndExt_(baseStem + "_v" + padded, ext);
    if (!hasNameConflict_(folder, candidate, selfFileId)) {
      return candidate;
    }
    versionNum++;
  }
  return desiredName;
}

function hasNameConflict_(folder, name, selfFileId) {
  const iter = folder.getFilesByName(name);
  while (iter.hasNext()) {
    const other = iter.next();
    if (other.getId() !== selfFileId) {
      return true;
    }
  }
  return false;
}

function ensurePath_(root, segments, dryRun) {
  let curr = root;
  for (let i = 0; i < segments.length; i++) {
    curr = getOrCreateChildFolder_(curr, segments[i], dryRun);
    if (!curr) return null;
  }
  return curr;
}

function getChildFolderByName_(parent, name) {
  if (!parent) return null;
  const iter = parent.getFoldersByName(name);
  return iter.hasNext() ? iter.next() : null;
}

function getOrCreateChildFolder_(parent, name, dryRun) {
  const existing = getChildFolderByName_(parent, name);
  if (existing) return existing;
  if (dryRun) {
    Logger.log("[dry-run] Would create folder: " + parent.getName() + "/" + name);
    return null;
  }
  return parent.createFolder(name);
}
