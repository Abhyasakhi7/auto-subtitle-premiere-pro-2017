/* Premiere Pro CC 2017 ExtendScript bridge. */
function autosubtitleJsonEscape(value) {
    return String(value === undefined || value === null ? "" : value)
        .replace(/\\/g, "\\\\")
        .replace(/"/g, "\\\"")
        .replace(/\r/g, "\\r")
        .replace(/\n/g, "\\n");
}

function autosubtitleTimeSeconds(timeObject, fallback) {
    try {
        if (timeObject !== undefined && timeObject !== null) {
            if (typeof timeObject === "number") return timeObject;
            if (timeObject.seconds !== undefined && timeObject.seconds !== null) {
                var n = parseFloat(timeObject.seconds);
                if (!isNaN(n)) return n;
            }
        }
    } catch (e) {}
    return fallback;
}

function autosubtitleCollectionCount(collection) {
    try {
        if (!collection) return 0;
        if (collection.length !== undefined) return Number(collection.length);
        if (collection.numItems !== undefined) return Number(collection.numItems);
        /* TrackCollection in Premiere Pro exposes numTracks, not length/numItems. */
        if (collection.numTracks !== undefined) return Number(collection.numTracks);
    } catch (e) {}
    return 0;
}

function autosubtitleCollectSelectedFromTracks(sequence) {
    var found = [];
    var trackTypes = ["videoTracks", "audioTracks"];
    var t, i, track, clips, clip, selected;
    for (t = 0; t < trackTypes.length; t++) {
        try {
            var tracks = sequence[trackTypes[t]];
            var trackCount = autosubtitleCollectionCount(tracks);
            for (i = 0; i < trackCount; i++) {
                track = tracks[i];
                clips = track ? track.clips : null;
                var clipCount = autosubtitleCollectionCount(clips);
                var j;
                for (j = 0; j < clipCount; j++) {
                    clip = clips[j];
                    selected = false;
                    try { selected = !!(clip && clip.isSelected && clip.isSelected()); } catch (e1) {}
                    if (selected) found.push(clip);
                }
            }
        } catch (e2) {}
    }
    return found;
}

function autosubtitleGetSelectedClip() {
    try {
        var sequence = app.project ? app.project.activeSequence : null;
        if (!sequence) {
            return '{"ok":false,"message":"Belum ada sequence aktif. Buka sequence terlebih dahulu."}';
        }

        var selected = null;
        var selectionError = "";
        try {
            if (typeof sequence.getSelection === "function") selected = sequence.getSelection();
        } catch (selectionException) {
            selectionError = selectionException.toString();
        }

        var count = autosubtitleCollectionCount(selected);
        var items = [];
        var i;
        for (i = 0; i < count; i++) {
            try {
                var selectedItem = selected[i];
                if (selectedItem) items.push(selectedItem);
            } catch (e3) {}
        }

        /* Fallback: scan every video/audio track. TrackCollection uses
           numTracks in Premiere's ExtendScript API. */
        if (items.length === 0) items = autosubtitleCollectSelectedFromTracks(sequence);

        if (items.length === 0) {
            var trackSummary = "";
            try {
                trackSummary = " Track video: " + autosubtitleCollectionCount(sequence.videoTracks) +
                    ", track audio: " + autosubtitleCollectionCount(sequence.audioTracks) + ".";
            } catch (trackError) {}
            var detail = selectionError ? " Detail: " + selectionError : "";
            return '{"ok":false,"message":"Premiere belum mengembalikan klip terpilih. Pastikan sequence aktif, klik bagian gambar/audio klip sampai terlihat highlight seleksi (bukan nama track atau playhead), lalu tekan Refresh lagi.' + autosubtitleJsonEscape(trackSummary + detail) + '"}';
        }

        /* Prefer a selected item that points to an actual source media file.
           Linked audio/video selections may produce two TrackItems; use the
           first usable source rather than rejecting the pair prematurely. */
        var clip = null;
        var projectItem = null;
        var mediaPath = "";
        var unusableCount = 0;
        for (i = 0; i < items.length; i++) {
            try {
                var candidate = items[i];
                var candidateItem = candidate ? candidate.projectItem : null;
                if (candidateItem && typeof candidateItem.getMediaPath === "function") {
                    var candidatePath = candidateItem.getMediaPath();
                    if (candidatePath) {
                        clip = candidate;
                        projectItem = candidateItem;
                        mediaPath = candidatePath;
                        break;
                    }
                }
            } catch (candidateError) {}
            unusableCount++;
        }
        if (!clip || !projectItem || !mediaPath) {
            return '{"ok":false,"message":"Klip terdeteksi, tetapi tidak memiliki file media sumber yang bisa dibaca. Pastikan klip bukan Graphic, Title, Adjustment Layer, atau media offline."}';
        }

        var sourceIn = autosubtitleTimeSeconds(clip.inPoint, 0);
        var sourceOut = autosubtitleTimeSeconds(clip.outPoint, -1);
        var timelineStart = autosubtitleTimeSeconds(clip.start, 0);
        if (sourceOut <= sourceIn) {
            return '{"ok":false,"message":"In/Out point klip tidak valid. Coba pilih klip lain dan tekan Refresh."}';
        }

        /* When multiple clips are selected, don't silently process an
           arbitrary one. Allow a linked A/V pair from the same source/range. */
        if (items.length > 1) {
            for (i = 0; i < items.length; i++) {
                var other = items[i];
                if (other === clip) continue;
                try {
                    var otherItem = other.projectItem;
                    var otherPath = otherItem && otherItem.getMediaPath ? otherItem.getMediaPath() : "";
                    if (!otherPath) continue;
                    var otherIn = autosubtitleTimeSeconds(other.inPoint, 0);
                    var otherOut = autosubtitleTimeSeconds(other.outPoint, -1);
                    var otherStart = autosubtitleTimeSeconds(other.start, 0);
                    if (otherPath !== mediaPath || Math.abs(otherIn - sourceIn) > 0.08 ||
                        Math.abs(otherOut - sourceOut) > 0.08 || Math.abs(otherStart - timelineStart) > 0.08) {
                        return '{"ok":false,"message":"Ada beberapa klip berbeda yang terpilih. Pilih hanya satu klip (atau pasangan audio-video yang linked), lalu tekan Refresh."}';
                    }
                } catch (linkedError) {}
            }
        }

        var clipName = projectItem.name || "Selected clip";
        return '{"ok":true,"path":"' + autosubtitleJsonEscape(mediaPath) +
            '","name":"' + autosubtitleJsonEscape(clipName) +
            '","sourceIn":' + sourceIn +
            ',"sourceOut":' + sourceOut +
            ',"timelineStart":' + timelineStart + '}';
    } catch (error) {
        return '{"ok":false,"message":"Gagal membaca klip terpilih: ' + autosubtitleJsonEscape(error.toString()) + '"}';
    }
}

function autosubtitleHostVersion() {
    try { return app.version; } catch (e) { return "unknown"; }
}
