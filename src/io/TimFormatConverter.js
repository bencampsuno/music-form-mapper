/**
 * TimFormatConverter - Converts between .tim (Audio Timeliner XML) and internal .atl (JSON) format
 *
 * .tim format:
 *   - XML with nested <Bubble> elements (nesting depth = level)
 *   - Times as "M:SS" or "M:SS.s" strings
 *   - Colors as "R,G,B" strings (0-255)
 *   - Annotations as HTML-formatted rich text inside <Annotation> child elements
 *   - <Marker> elements with time and label attributes
 *   - Root <Timeline> element with metadata attributes
 *
 * Internal .atl format:
 *   - JSON with flat arrays of timepoints, bubbles, markers
 *   - Times as float seconds
 *   - Colors as hex strings (#RRGGBB)
 *   - Annotations as plain text
 *   - Bubbles reference timepoints by ID
 */
export class TimFormatConverter {

  // ─── IMPORT: .tim XML → internal format ────────────────────────────

  /**
   * Parse a .tim XML string into the internal timeline JSON format
   * @param {string} xmlString - Raw .tim file content
   * @returns {object} - Timeline data in internal format
   */
  static importTim(xmlString) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlString, 'application/xml');

    const parseError = doc.querySelector('parsererror');
    if (parseError) {
      throw new Error('Invalid .tim file: XML parse error');
    }

    const timelineEl = doc.querySelector('Timeline');
    if (!timelineEl) {
      throw new Error('Invalid .tim file: no <Timeline> element found');
    }

    // Parse metadata
    const title = timelineEl.getAttribute('title') || 'Untitled Timeline';
    const description = TimFormatConverter._stripHtml(
      timelineEl.getAttribute('description') || ''
    );
    const mediaLength = parseInt(timelineEl.getAttribute('mediaLength') || '0', 10);
    const audioDuration = mediaLength / 1000; // ms → seconds
    const mediaContent = timelineEl.getAttribute('mediaContent') || '';

    // Parse level colors
    const levelColors = [];
    const levelColorEls = timelineEl.querySelectorAll('LevelColors > LevelColor');
    for (const el of levelColorEls) {
      const rgb = el.textContent.trim();
      const hex = TimFormatConverter._rgbStringToHex(rgb);
      if (hex) levelColors.push(hex);
    }

    // Parse markers
    const timMarkers = [];
    const markerEls = timelineEl.querySelectorAll(':scope > Marker');
    for (const el of markerEls) {
      const time = TimFormatConverter._parseTimeString(el.getAttribute('time') || '0:00');
      const label = el.getAttribute('label') || '';
      timMarkers.push({ time, label });
    }

    // Parse bubbles recursively
    // The top-level <Bubble> children of <Timeline> (excluding those inside LevelColors)
    // represent the outermost grouping
    const timepoints = [];
    const bubbles = [];
    const timepointMap = new Map(); // time → timepoint id (dedup)

    /**
     * Get or create a timepoint at a given time
     */
    function getOrCreateTimepoint(time) {
      // Round to avoid floating point dedup issues
      const key = Math.round(time * 1000);
      if (timepointMap.has(key)) {
        return timepointMap.get(key);
      }
      const id = 'id_' + Math.random().toString(36).substr(2, 9);
      const tp = { id, time, label: '' };
      timepoints.push(tp);
      timepointMap.set(key, id);
      return id;
    }

    /**
     * Recursively parse a <Bubble> element
     * @param {Element} bubbleEl - The <Bubble> DOM element
     * @param {number} depth - Current nesting depth (1-based level for leaves)
     * @param {number} maxDepth - Maximum depth found in tree (for level calculation)
     */
    function parseBubbleTree(bubbleEl) {
      const children = Array.from(bubbleEl.children).filter(
        el => el.tagName === 'Bubble'
      );

      const time = TimFormatConverter._parseTimeString(
        bubbleEl.getAttribute('time') || '0:00'
      );
      const label = bubbleEl.getAttribute('label') || '';
      const colorRgb = bubbleEl.getAttribute('color') || '166,202,240';
      const color = TimFormatConverter._rgbStringToHex(colorRgb);

      // Parse annotation
      const annotationEl = Array.from(bubbleEl.children).find(
        el => el.tagName === 'Annotation'
      );
      const annotation = annotationEl
        ? TimFormatConverter._stripHtml(annotationEl.textContent || '')
        : '';

      if (children.length === 0) {
        // Leaf bubble - return raw info, level will be assigned later
        return {
          type: 'leaf',
          time,
          label,
          color,
          annotation,
          children: []
        };
      }

      // Recurse into children
      const parsedChildren = children.map(child => parseBubbleTree(child));

      return {
        type: 'group',
        time,
        label,
        color,
        annotation,
        children: parsedChildren
      };
    }

    /**
     * Calculate the depth of a parsed bubble tree node
     */
    function getDepth(node) {
      if (node.children.length === 0) return 1;
      return 1 + Math.max(...node.children.map(getDepth));
    }

    /**
     * Flatten the tree into bubbles with correct levels
     * Level 1 = innermost (leaves), higher = further out
     * @param {object} node - Parsed tree node
     * @param {number} level - The level for this node
     * @param {number} endTime - The end time for this node (start time of next sibling, or parent's end)
     */
    function flattenTree(node, level, endTime) {
      const startTpId = getOrCreateTimepoint(node.time);
      const endTpId = getOrCreateTimepoint(endTime);

      bubbles.push({
        id: 'id_' + Math.random().toString(36).substr(2, 9),
        startTimepointId: startTpId,
        endTimepointId: endTpId,
        level,
        label: node.label,
        color: node.color,
        annotation: node.annotation
      });

      // Flatten children - children get level - 1 (they're inner/lower)
      for (let i = 0; i < node.children.length; i++) {
        const child = node.children[i];
        // Child end time = next sibling's start time, or this node's end time
        const childEnd = (i + 1 < node.children.length)
          ? node.children[i + 1].time
          : endTime;
        flattenTree(child, level - 1, childEnd);
      }
    }

    // Get top-level bubbles (direct children of <Timeline> that are <Bubble>)
    const topBubbleEls = Array.from(timelineEl.children).filter(
      el => el.tagName === 'Bubble'
    );

    // Parse all top-level bubble trees
    const parsedTrees = topBubbleEls.map(el => parseBubbleTree(el));

    // Determine the maximum depth across all trees to assign levels
    const maxDepth = parsedTrees.length > 0
      ? Math.max(...parsedTrees.map(getDepth))
      : 1;

    // Ensure we have an end timepoint at the audio duration
    // Flatten each tree
    for (let i = 0; i < parsedTrees.length; i++) {
      const tree = parsedTrees[i];
      // End time = next top-level tree's start, or audioDuration
      const endTime = (i + 1 < parsedTrees.length)
        ? parsedTrees[i + 1].time
        : audioDuration;
      flattenTree(tree, maxDepth, endTime);
    }

    // Sort timepoints by time
    timepoints.sort((a, b) => a.time - b.time);

    // Build markers
    const markers = timMarkers.map(m => ({
      id: 'id_' + Math.random().toString(36).substr(2, 9),
      time: m.time,
      label: m.label
    }));

    // Build settings
    const settings = {
      bubbleShape: 'rounded',
      colorScheme: 'default',
      levelColors: levelColors.length > 0
        ? levelColors.slice(0, Math.max(6, maxDepth))
        : ['#4A90D9', '#7CB342', '#FFA726', '#AB47BC', '#26A69A', '#EF5350'],
      fontSize: 13,
      fontFamily: 'system',
      fontBold: false,
      fontItalic: false,
      hiddenLevels: [],
      showTimecodes: !(timelineEl.getAttribute('visibleTimes') === 'false'),
      timecodeHiddenLevels: []
    };

    return {
      version: '1.1',
      title,
      description,
      audioFile: mediaContent || null,
      audioDuration,
      settings,
      timepoints,
      bubbles,
      markers,
      analysisLayers: [{ id: 'default', name: 'Analysis 1', visible: true }],
      currentLayerId: 'default'
    };
  }

  // ─── EXPORT: internal format → .tim XML ────────────────────────────

  /**
   * Export internal timeline JSON to .tim XML string
   * @param {object} data - Timeline data from timeline.toJSON()
   * @returns {string} - .tim XML string
   */
  static exportTim(data) {
    const mediaLength = Math.round((data.audioDuration || 0) * 1000);

    // Build level colors XML
    const levelColors = data.settings?.levelColors || ['#4A90D9', '#7CB342', '#FFA726', '#AB47BC', '#26A69A', '#EF5350'];
    // Pad to 12 colors as .tim expects
    while (levelColors.length < 12) {
      levelColors.push('#FFFFFF');
    }
    const levelColorsXml = levelColors.map(hex => {
      const rgb = TimFormatConverter._hexToRgbString(hex);
      return `\n<LevelColor>${rgb}</LevelColor>`;
    }).join('');

    // Build the nested bubble tree from flat data
    const bubbleTree = TimFormatConverter._buildBubbleTree(data);

    // Build markers XML
    const markersXml = (data.markers || []).map(m => {
      const timeStr = TimFormatConverter._formatTimeString(m.time);
      const label = TimFormatConverter._escapeXmlAttr(m.label || '');
      return `\n<Marker label="${label}" time="${timeStr}"/>`;
    }).join('');

    // Build description attribute
    const descAttr = TimFormatConverter._escapeXmlAttr(
      `<span style="margin-bottom: 0"><font size="16pt" face="java.awt.Font[family=Dialog,name=Arial Unicode MS,style=plain,size=11]">${TimFormatConverter._escapeXmlAttr(data.description || '')}</font>`
    );

    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>

<!--To open this file, start Audio Timeliner and choose "Open Timeline..." from the File menu. Locate your copy of this file and open it.)--><Timeline BWBubbles="false" autoscale="true" bgColor="255,255,255" bubbleHeight="32" bubbleType="0" clickPlay="false" description="${descAttr}" editable="true" mediaContent="${TimFormatConverter._escapeXmlAttr(data.audioFile || '')}" mediaLength="${mediaLength}" mediaOffset="0" resizable="true" stopPlay="false" title="${TimFormatConverter._escapeXmlAttr(data.title || 'Untitled')}" visibleMarkerTimes="false" visibleTimes="false">

<LevelColors>${levelColorsXml}

</LevelColors>
${bubbleTree}${markersXml}

</Timeline>`;

    return xml;
  }

  /**
   * Build nested XML bubble tree from flat bubble/timepoint arrays
   * @param {object} data - Timeline data
   * @returns {string} - XML string of nested bubbles
   */
  static _buildBubbleTree(data) {
    const timepoints = data.timepoints || [];
    const bubbles = data.bubbles || [];

    if (bubbles.length === 0) return '';

    // Resolve timepoint IDs to times for each bubble
    const tpMap = new Map();
    for (const tp of timepoints) {
      tpMap.set(tp.id, tp.time);
    }

    const bubblesWithTimes = bubbles.map(b => ({
      ...b,
      startTime: tpMap.get(b.startTimepointId) || 0,
      endTime: tpMap.get(b.endTimepointId) || 0
    }));

    // Sort by level descending (highest = outermost), then by start time
    bubblesWithTimes.sort((a, b) => {
      if (b.level !== a.level) return b.level - a.level;
      return a.startTime - b.startTime;
    });

    // Find the max level
    const maxLevel = Math.max(...bubblesWithTimes.map(b => b.level));

    /**
     * Recursively build XML for a bubble and its children
     */
    function buildBubbleXml(bubble, indent) {
      const timeStr = TimFormatConverter._formatTimeString(bubble.startTime);
      const colorRgb = TimFormatConverter._hexToRgbString(bubble.color || '#4A90D9');
      const label = bubble.label ? ` label="${TimFormatConverter._escapeXmlAttr(bubble.label)}"` : '';
      const levelAttr = bubble.level; // .tim uses 1-based but we keep internal level

      // Find children: bubbles one level below that fit within this bubble's time range
      const children = bubblesWithTimes.filter(b =>
        b.level === bubble.level - 1 &&
        b.startTime >= bubble.startTime - 0.01 &&
        b.endTime <= bubble.endTime + 0.01
      );
      children.sort((a, b) => a.startTime - b.startTime);

      // Build annotation XML
      let annotationXml = '';
      if (bubble.annotation) {
        const annotationHtml = `<span style="margin-bottom: 0"><font size="18pt" face="Arial Unicode MS">${TimFormatConverter._escapeXml(bubble.annotation)}</font>`;
        annotationXml = `\n${indent}  <Annotation>${annotationHtml}</Annotation>`;
      }

      if (children.length === 0) {
        // Leaf bubble
        return `\n${indent}<Bubble color="${colorRgb}"${label} level="${levelAttr}" time="${timeStr}">${annotationXml}\n${indent}</Bubble>`;
      }

      // Parent bubble with children
      let childrenXml = '';
      for (const child of children) {
        childrenXml += buildBubbleXml(child, indent + '  ');
      }

      return `\n${indent}<Bubble color="${colorRgb}"${label} level="${levelAttr}" time="${timeStr}">${annotationXml}${childrenXml}\n${indent}</Bubble>`;
    }

    // Get top-level bubbles (highest level)
    const topBubbles = bubblesWithTimes.filter(b => b.level === maxLevel);
    topBubbles.sort((a, b) => a.startTime - b.startTime);

    // Also get any bubbles at levels below maxLevel that aren't contained by any top-level bubble
    // (orphans that exist outside the hierarchy)
    const allContainedIds = new Set();
    function collectContained(parentBubble) {
      const children = bubblesWithTimes.filter(b =>
        b.level === parentBubble.level - 1 &&
        b.startTime >= parentBubble.startTime - 0.01 &&
        b.endTime <= parentBubble.endTime + 0.01
      );
      for (const child of children) {
        allContainedIds.add(child.id);
        collectContained(child);
      }
    }
    for (const top of topBubbles) {
      allContainedIds.add(top.id);
      collectContained(top);
    }

    // Build XML for top-level bubbles
    let xml = '';
    for (const bubble of topBubbles) {
      xml += buildBubbleXml(bubble, '');
    }

    // Any orphaned bubbles get added at top level too
    const orphans = bubblesWithTimes.filter(b => !allContainedIds.has(b.id));
    orphans.sort((a, b) => a.startTime - b.startTime);
    for (const orphan of orphans) {
      xml += buildBubbleXml(orphan, '');
    }

    return xml;
  }

  // ─── UTILITY METHODS ────────────────────────────────────────────────

  /**
   * Parse a time string like "M:SS", "M:SS.s", or "H:MM:SS" into seconds
   */
  static _parseTimeString(timeStr) {
    if (!timeStr) return 0;
    const parts = timeStr.split(':');
    if (parts.length === 2) {
      // M:SS or M:SS.s
      const minutes = parseInt(parts[0], 10) || 0;
      const seconds = parseFloat(parts[1]) || 0;
      return minutes * 60 + seconds;
    } else if (parts.length === 3) {
      // H:MM:SS
      const hours = parseInt(parts[0], 10) || 0;
      const minutes = parseInt(parts[1], 10) || 0;
      const seconds = parseFloat(parts[2]) || 0;
      return hours * 3600 + minutes * 60 + seconds;
    }
    return parseFloat(timeStr) || 0;
  }

  /**
   * Format seconds as "M:SS.s" or "M:SS" time string
   */
  static _formatTimeString(seconds) {
    if (!seconds || seconds < 0) return '0:00';
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    // Include decimal only if fractional part is significant
    const sStr = s < 10
      ? (Number.isInteger(s) ? `0${s}` : `0${s.toFixed(1)}`)
      : (Number.isInteger(s) ? `${s}` : `${s.toFixed(1)}`);
    // Clean up trailing .0
    const cleaned = sStr.replace(/\.0$/, '');
    return `${m}:${cleaned.padStart(2, '0')}`;
  }

  /**
   * Convert "R,G,B" string to "#RRGGBB" hex
   */
  static _rgbStringToHex(rgbStr) {
    if (!rgbStr) return '#4A90D9';
    const parts = rgbStr.split(',').map(s => parseInt(s.trim(), 10));
    if (parts.length !== 3 || parts.some(isNaN)) return '#4A90D9';
    return '#' + parts.map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  /**
   * Convert "#RRGGBB" hex to "R,G,B" string
   */
  static _hexToRgbString(hex) {
    if (!hex || hex.length < 7) return '166,202,240';
    const r = parseInt(hex.substr(1, 2), 16);
    const g = parseInt(hex.substr(3, 2), 16);
    const b = parseInt(hex.substr(5, 2), 16);
    return `${r},${g},${b}`;
  }

  /**
   * Strip HTML tags and decode entities to plain text
   */
  static _stripHtml(html) {
    if (!html) return '';
    // Replace <br> variants with newlines
    let text = html.replace(/<br\s*\/?>/gi, '\n');
    // Remove all other HTML tags
    text = text.replace(/<[^>]*>/g, '');
    // Decode common HTML entities
    text = text.replace(/&amp;/g, '&');
    text = text.replace(/&lt;/g, '<');
    text = text.replace(/&gt;/g, '>');
    text = text.replace(/&quot;/g, '"');
    text = text.replace(/&#8203;/g, ''); // zero-width space
    text = text.replace(/&nbsp;/g, ' ');
    // Collapse multiple newlines
    text = text.replace(/\n{3,}/g, '\n\n');
    return text.trim();
  }

  /**
   * Escape special characters for XML attribute values
   */
  static _escapeXmlAttr(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  /**
   * Escape special characters for XML text content
   */
  static _escapeXml(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br style="margin-bottom: 0">');
  }

  /**
   * Detect if a file string is .tim XML format (vs JSON)
   */
  static isTimFormat(content) {
    const trimmed = content.trimStart();
    return trimmed.startsWith('<?xml') || trimmed.startsWith('<Timeline') || trimmed.startsWith('<!--');
  }
}
