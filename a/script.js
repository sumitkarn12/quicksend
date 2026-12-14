
class ObservableMap extends Map {
  constructor(iterable) {
    super();
    this.events = new EventTarget();

    // Populate initial items without triggering events (optional)
    if (iterable) {
      for (const [key, value] of iterable) {
        super.set(key, value);
      }
    }
  }

  set(key, value) {
    const isUpdate = this.has(key);
    const oldValue = this.get(key);
    
    super.set(key, value);

    const eventType = isUpdate ? 'update' : 'add';
    const detail = { key, value, ...(isUpdate && { oldValue }) };

    this.events.dispatchEvent(new CustomEvent(eventType, { detail }));
    this.events.dispatchEvent(new CustomEvent('change', { detail: { type: eventType, ...detail } }));

    return this; // Preserve standard Map chaining
  }

  delete(key) {
    if (!this.has(key)) return false;

    const oldValue = this.get(key);
    const result = super.delete(key);

    if (result) {
      const detail = { key, oldValue };
      this.events.dispatchEvent(new CustomEvent('remove', { detail }));
      this.events.dispatchEvent(new CustomEvent('change', { detail: { type: 'remove', ...detail } }));
    }

    return result;
  }

  clear() {
    if (this.size === 0) return;

    const entries = Array.from(this.entries());
    super.clear();

    for (const [key, oldValue] of entries) {
      const detail = { key, oldValue };
      this.events.dispatchEvent(new CustomEvent('remove', { detail }));
      this.events.dispatchEvent(new CustomEvent('change', { detail: { type: 'remove', ...detail } }));
    }
  }

  // Helper methods to match standard event listener syntax
  addEventListener(type, listener, options) {
    this.events.addEventListener(type, listener, options);
  }

  removeEventListener(type, listener, options) {
    this.events.removeEventListener(type, listener, options);
  }
}

const ALLOWED_FILE_SIZE = 25;
const ALLOWED_MAX_CONNECTION = 4;
const APP_ID = "quicktext.p2p.v1";
const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const roomInput = document.getElementById("roomInput");
const joinBtn = document.getElementById("joinBtn");
const newRoomBtn = document.getElementById("newRoomBtn");
const qrImg = document.getElementById("qrImg");
const shareBtn = document.getElementById("shareBtn");
const shareIcon = document.getElementById("shareIcon");
const peerTag = document.getElementById("peerTag");
const peerCount = document.getElementById("peerCount");
const chatStream = document.getElementById("chatStream");
const bubbleList = document.getElementById("bubbleList");
const emptyNotice = document.getElementById("emptyNotice");
const emptyChatbox = document.getElementById("emptyChatbox");
const msgInput = document.getElementById("msgInput");
const fileInput = document.getElementById("fileInput");
const sendBtn = document.getElementById("sendBtn");
const attachmentBtn = document.getElementById("attachmentBtn");
const composerEL = document.getElementById("composer");

let joinRoomFn = null;
let room = null;
let textAction = null;
let activeCode = "";
let profile = null;
const peers = new Set();
const msgs = new ObservableMap();
const bubbleGroup = (() => {
    let group = null;
    let userId = null;
    function c() {
        group = document.createElement("div");
        group.classList.add("bubble-group", "is-flex", "is-flex-direction-column", "is-clipped");
        group.id = randomCode().toLowerCase();
        group.dataset.user = userId;
        bubbleList.append( group );
        return group;
    }
    return {
        get( u, isNew ) {
            if ( isNew ) {
                userId = u;
                group = c();
                return group;
            }
            if ( userId == u ) {
                if ( !group )
                    group = c();
                return group;
            } else {
                userId = u;
                group = c();
                return group;
            }
        },
        currentUser() {
            return userId;
        }
    };
})();
const bubbleEL = (function() {
    let idx = 0;
    function baseEL( o ) {
        const row = document.createElement("div");
        row.dataset.id = String(++idx);
        row.className = `bubble-row is-flex is-align-items-center is-gap-1 ${o.isSent ? "bubble-right" : "bubble-left"}`;
        if (o.isSent)
            row.classList.add("is-flex-direction-row-reverse");
        let b = bubbleGroup.get( o.userId );
        b.append( row );
        setTimeout(() => row.scrollIntoView({ block: "end"}), 500);
        return row;
    }
    function copyEL() {
        const cpBtn = document.createElement("button");
        cpBtn.type = "button";
        cpBtn.className = "bubble-btn button is-small is-white is-rounded p-1";
        const cpIcon = document.createElement("span");
        cpIcon.className = "ms-icon";
        cpIcon.style.fontSize = "1rem";
        cpIcon.textContent = "content_copy";
        cpBtn.appendChild(cpIcon);
        return cpBtn;
    }
    return {
        text(o) {
            const content = document.createElement("div");
            content.className = `bubble content py-2 px-5 msg-text notification mb-0 is-${o.isSent?"success":"info"}`;
            content.dataset.progress = (o.progress || 0) *100;
            content.innerHTML = DOMPurify.sanitize( marked.parse( o.text ) );
            const ts = document.createElement("div");
            ts.className = "bubble-ts";
            ts.textContent = o.timestamp || (new Date()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
            let cpBtn = copyEL();
            cpBtn.addEventListener("click", async () => {
                let cpIcon = cpBtn.querySelector(".ms-icon");
                await copySafe(o.text);
                cpIcon.textContent = "check";
                setTimeout(() => (cpIcon.textContent = "content_copy"), 1000);
            });
            let row = baseEL( o );
            row.append( content, cpBtn, ts );
            row.dataset.type = "text";
            let b = bubbleGroup.get( o.userId );
            b.append( row );
            msgs.set( hashCode(o.text+o.isSent), row );
            return row;
        },
        image(o) {
            console.log( "IMAGE", o );
            let ext = o.file.name.split(".");
            ext = ext[ext.length-1];

            const a = document.createElement("a");
            a.dataset.size = o.size;
            a.classList.add("is-relative","bubble-img", "file-link", "is-clipped");
            const blob = new Blob([o.file], { type: o.file.type });
            a.href = URL.createObjectURL( blob );
            a.download = o.file.name;
            const img = document.createElement("img");
            img.classList.add("image");
            img.src = o.file.type.startsWith("image")?a.href:"https://placehold.co/200x200/EEE/31343C?font=playfair-display&text="+ext;
            img.setAttribute("alt", o.file.name);
            a.dataset.progress = (o.progress || 0) *100;

            let caption = document.createElement("p");
            caption.classList.add("caption");
            caption.textContent = o.file.name;
            
            a.append( img, caption );

            const ts = document.createElement("div");
            ts.className = "bubble-ts";
            ts.textContent = o.timestamp || (new Date()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
            let row = baseEL( o );
            row.append( a, ts );
            row.dataset.type = "image";
            let b = bubbleGroup.get( o.userId );
            b.append( row );
            msgs.set( hashCode(o.file.name+o.isSent), row );
            return row;
        },
        progress(o) {
            const p = document.createElement("p");
            p.classList.add( "is-size-7" );
            p.innerText = o.text;
            const el = document.createElement("progress");
            el.classList.add("progress", "is-small");
            el.setAttribute("value", o.progress);
            el.setAttribute("max", "100");
            el.innerText = o.progress+"%";
            const div = document.createElement("div");
            div.classList.add( "notification", "p-3", "mb-0" );
            div.append( p, el);

            let row = baseEL( o );
            row.append( div );
            row.dataset.type = "progress";
            let b = bubbleGroup.get( o.userId );
            b.append( row );
            msgs.set( hashCode(o.text+o.isSent), row );
            return row;
        }
    };
})();

function throttle(fn, delay) {
  let lastCall = 0;
  let timeoutId = null;

  return function (...args) {
    const now = Date.now();
    const remaining = delay - (now - lastCall);

    // Clear any pending trailing call so only the latest one runs
    if (timeoutId) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }

    if (remaining <= 0) {
      // Leading edge: runs immediately on the first call (or after cooldown)
      lastCall = now;
      fn.apply(this, args);
    } else {
      // Trailing edge: schedules the latest call for when the cooldown finishes
      timeoutId = setTimeout(() => {
        lastCall = Date.now();
        timeoutId = null;
        fn.apply(this, args);
      }, remaining);
    }
  };
}

function cleanCode(val) {
    return (val || "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 5);
}

function randomCode() {
    const bytes = new Uint8Array(5);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => CHARS[b % CHARS.length]).join("");
}

function hashCode( t ) {
    return t.split("").reduce( (s,k) => k.charCodeAt()+s, 0 );
}

function shareUrl(code) {
    const url = new URL(window.location.href);
    url.searchParams.set("room", code);
    return url.toString();
}

async function copySafe(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        return ok;
    }
}

function refreshQr() {
    const target = shareUrl(activeCode);
    const params = new URLSearchParams({ data: target, size: "220x220", margin: "8" });
    qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?${params.toString()}`;
    document.querySelector(`#emptyNotice .qr-frame img`).src = `https://api.qrserver.com/v1/create-qr-code/?${params.toString()}`;
}

function updatePeersUi() {
    const bw = document.querySelector("#bubbleWrapper");
    const connected = peers.size > 0;
    peerCount.textContent = peers.size == 0?`Only you`:`You and ${peers.size} more`;
    peerTag.className = connected ? "tag is-success is-rounded mb-0" : "tag is-warning is-rounded mb-0";
    if ( connected ) {
        composerEL.classList.remove( "is-hidden" );
        bw.classList.remove( "is-hidden" );
        emptyNotice.classList.add("is-hidden");
    } else {
        composerEL.classList.add( "is-hidden" );
        bw.classList.add( "is-hidden" );
        emptyNotice.classList.remove("is-hidden");
    }
    emptyNotice.querySelectorAll(".app-link").forEach( e => e.textContent = location.origin );
    emptyNotice.querySelectorAll(".app-code").forEach( e => e.textContent = activeCode );
}

async function connectRoom(code) {
    const target = cleanCode(code);
    if (target.length !== 5) return;
    
    joinBtn.classList.add("is-loading");

    if (room) {
        peers.clear();
        await room.leave();
        room = null;
    }

    activeCode = target;
    roomInput.value = target;

    const u = new URL(window.location.href);
    u.searchParams.set("room", target);
    window.history.replaceState({}, "", u.toString());

    refreshQr();

    if (!joinRoomFn) {
        const mod = await import("https://esm.run/trystero");
        joinRoomFn = mod.joinRoom;
    }
    
    try {
        room = joinRoomFn({ appId: APP_ID, maxUsers: ALLOWED_MAX_CONNECTION }, target);
        profile = await room.getSelf();
    } catch( e ) {
        console.log( "ERROR JOINING ROOM", e );
        alert( "ERRO JOINING ROOM" );
    }

    textAction = room.makeAction("text");

    room.onUserJoin(({userId}) => {
        peers.add(userId);
        updatePeersUi();
        SonicFX.success();
        bubbleEL.text({
            text: `Joined.`,
            progress: 0,
            isSent: false,
            userId: userId
        });
    });

    room.onUserLeave(({userId}) => {
        peers.delete(userId);
        updatePeersUi();
        SonicFX.click();
        bubbleEL.text({
            text: `Left.`,
            progress: 0,
            isSent: false,
            userId: userId
        });
    });
    
    room.onError( err => {
        if ( err.code == "room-full" ) {
            alert( `The room with code **${activeCode}** is out of capacity. Please create a new room.` );
        } else {
            alert( JSON.stringify( err ) );
        }
    });
    
    const showProgress = throttle(( prog, config ) => {
        let el = msgs.get( hashCode("progress"+config.metadata.name+false) );
        console.log( "RECEIVING", el, config.metadata.name );
        if ( prog == 1 ) {
            el?.remove();
            console.log( "RECEIVE COMPLETED", el, config.metadata.name );
            return;
        }
        if ( el ) {
            el.querySelector(".progress").setAttribute( "value", Math.round(prog*100) );
            return;
        }
        bubbleEL.progress({
            text: "progress"+config.metadata.name,
            isSent: false,
            progress: Math.round(prog*100),
            userId: config.userId
        });
    }, 1000);
    
    textAction.onReceiveProgress( (prog, config) =>  showProgress(prog, config));
    
    textAction.onMessage((payload, d) => {
        if (typeof payload === "string" && payload.trim()) {
            bubbleEL.text({
                text: payload,
                isSent: false,
                userId: d.userId,
                progress: 0
            });
        } else {
            const blob = new Blob([payload], {type: d.metadata.type});
            const myFile = new File([blob], d.metadata.name, {
              type: blob.type,
              lastModified: Date.now(),
            });
            let size = myFile.size/(1024*1024) < 1?Math.round(myFile.size/1024)+"KB":Math.round(myFile.size/(1024*1024))+"MB";
            let row = bubbleEL.image({
                file: myFile,
                isSent: false,
                size: size,
                userId: d.userId,
                progress: 0
            });
        }
        SonicFX.unlock();
    });

    updatePeersUi();
    room.ready.catch( err => {
        console.log( "ERROR JOINING ROOM", err );
        alert( "ERROR JOINING ROOM-READY", err );
    }).finally( () => {
        joinBtn.classList.remove("is-loading");
    });
}

function sendCurrentText() {
    const val = msgInput.value.trim();
    if (!val || !textAction) return;
    textAction.send(val);
    bubbleEL.text({
        text: val,
        isSent: true,
        userId: profile.userId,
        progress: 0
    });
    msgInput.value = "";
}

function sendAllowedLimitError( files ) {
    let size = files.reduce((s,c) => s+c.size, 0);
    let fileName = files.reduce( (s,c, i) => `${s}
- ${c.name}`, "" );
    let m = `### ERROR
File size is greater than allowed limit.

**ALLOWED LIMIT**: ${ALLOWED_FILE_SIZE}MB

**FILE SIZE**: ${Math.ceil(size/(1024*1024))}MB

**FILE COUNT**: ${files.length}

**FILE NAME${files.length>1?"S":""}**: ${fileName}`;
    bubbleEL.text({ text: m, progress: 0, userId: profile.userId, isSent: true });
}

async function sendFile( f, type, dontsend ) {
    console.log( "CHECK", type );
    if ( f.size/(1024*1024) > ALLOWED_FILE_SIZE ) {
        sendAllowedLimitError( [f] );
        return;
    }
    try {
        let size = f.size/(1024*1024) < 1?Math.round(f.size/1024)+"KB":Math.round(f.size/(1024*1024))+"MB";
        let fname = randomCode()+"-"+f.name;
        let row = bubbleEL.image({
            file: f,
            isSent: true,
            size: size,
            userId: profile.userId,
            progress: 0
        });
        await textAction.send( f, {
            metadata: { name:fname, type: f.type, size: f.size },
            onProgress: p => {
                row.querySelector(".file-link").dataset.progress = p*100;
                if ( p == 1 ) {
                    row.querySelector(".file-link").dataset.progress = 0;
                }
            }
        });
    } catch(e){
        console.log( e );
    }
}
function sendFiles( fs ) {
    if ( fs.length > 0 ) {
        let totalSize = Array.from(fs).reduce( (s, c) => s+c.size, 0 );
        if ( Math.round(totalSize/(1024*1024)) < ALLOWED_FILE_SIZE ) {
            Array.from(fs).forEach( f => sendFile( f ) );
        } else {
            sendAllowedLimitError( Array.from(fs) );
        }
    }
}

shareBtn.addEventListener("click", async () => {
    if (!activeCode) return;
    await copySafe(shareUrl(activeCode));
    shareIcon.textContent = "check";
    clearTimeout(shareBtn._t);
    shareBtn._t = setTimeout(() => {
        shareIcon.textContent = "link";
    }, 1200);
});
roomInput.addEventListener("input", () => {
    roomInput.value = cleanCode(roomInput.value);
});
emptyNotice.querySelector("#room")?.addEventListener("input", (e) => {
    e.target.value = cleanCode(e.target.value);
});
roomInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") connectRoom(roomInput.value);
});
joinBtn.addEventListener("click", () => connectRoom(roomInput.value));
newRoomBtn.addEventListener("click", () => connectRoom(randomCode()));
msgInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendCurrentText();
    }
});
sendBtn.addEventListener("click", sendCurrentText);
attachmentBtn.addEventListener("click", (e)=> fileInput.click());

fileInput.addEventListener("change", async e => {
    await sendFile( e.target.files[0] );
});
document.addEventListener('paste', (event) => {
  const files = event.clipboardData?.files;

  if (files && files.length > 0) {
      sendFiles( files );
  }
});
chatStream.addEventListener("dragover", e => {
    e.preventDefault();
    chatStream.classList.add( "has-background-primary" );
});
chatStream.addEventListener("dragleave", e => {
    e.preventDefault();
    chatStream.classList.remove( "has-background-primary" );
});
chatStream.addEventListener("drop", e => {
    e.preventDefault();
    chatStream.classList.remove( "has-background-primary" );
    sendFiles(e.dataTransfer.files);
});

emptyNotice.querySelector( "#copyLinkBtn" ).addEventListener( "click", e => {
    let t = location.origin+"?room="+activeCode;
    copySafe( t );
    clearTimeout(e.target._t);
    e.target.classList.add("is-loading");
    e.target._t = setTimeout( () => {
        e.target.classList.remove("is-loading");    
    }, 1000 );
});
emptyNotice.querySelector( "#copyCodeBtn" ).addEventListener( "click", e => {
    copySafe( activeCode );
    clearTimeout(e.target._t);
    e.target.classList.add("is-loading");
    e.target._t = setTimeout( () => {
        e.target.classList.remove("is-loading");    
    }, 1000 );
});

const initialCode = cleanCode(new URLSearchParams(window.location.search).get("room")) || randomCode();
connectRoom(initialCode);
