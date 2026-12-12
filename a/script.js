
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
const peers = new Set();
const msgs = new Map();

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
    peerCount.textContent = String(peers.size);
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

function appendBubble(text, side, file, progress) {
    if (emptyNotice) emptyNotice.classList.add("is-hidden");
    
    let r = msgs.get( hashCode( text+side ) );
        
    if ( r ) {
        let b = r.querySelector(".bubble");
        b.dataset.count = parseInt( b.dataset.count || 1 ) + 1;
        bubbleList.appendChild(r);
        chatStream.scrollTop = chatStream.scrollHeight;
        b.dataset.progress = (progress || 0) *100;
        return;
    }
    
    const isSent = side === "sent";
    const row = document.createElement("div");
    row.className = `bubble-row is-flex is-align-items-center is-gap-1 is-justify-content-flex-${isSent ? "end bubble-right" : "start bubble-left"}`;

    const bubble = document.createElement("div");
    bubble.className = `is-flex is-flex-direction-column is-align-items-flex-${isSent?"end":"start"}`;
    
    if ( file ) {
        let size = file.size/(1024*1024) < 1?Math.round(file.size/1024)+" KB":Math.round(file.size/(1024*1024))+" MB";
        console.log( "FILE", file );
        const fileName = file.name;
        let ext = fileName.split(".");
        ext = ext[ext.length-1];
        const a = document.createElement("a");
        a.dataset.size = size;
        a.classList.add("is-relative","file-link");
        const blob = new Blob([file], { type: file.type });
        a.href = URL.createObjectURL( blob );
        a.download = fileName;
        const img = document.createElement("img");
        img.className = "bubble-img";
        img.src = file.type.startsWith("image")?a.href:"https://placehold.co/200x200/EEE/31343C?font=playfair-display&text="+ext;
        a.dataset.progress = (progress || 0) *100;
        a.append( img );
        bubble.append( a );
    }

    const content = document.createElement("div");
    content.className = `bubble content py-2 px-5 msg-text notification is-${isSent?"success":"info"}`;
    content.dataset.progress = (progress || 0) *100;
    content.innerHTML = DOMPurify.sanitize( marked.parse( text ) );
    bubble.appendChild(content);
    if ( file && file.type.startsWith("image") ) content.classList.add("is-hidden");

    const ts = document.createElement("div");
    ts.className = "bubble-ts";
    ts.textContent = (new Date()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });

    const cpBtn = document.createElement("button");
    cpBtn.type = "button";
    cpBtn.className = "bubble-btn button is-small is-white is-rounded p-1";
    const cpIcon = document.createElement("span");
    cpIcon.className = "ms-icon";
    cpIcon.style.fontSize = "1rem";
    cpIcon.textContent = "content_copy";
    cpBtn.appendChild(cpIcon);
    cpBtn.addEventListener("click", async () => {
        await copySafe(text);
        cpIcon.textContent = "check";
        setTimeout(() => (cpIcon.textContent = "content_copy"), 1000);
    });
    
    if (isSent) {
        row.append(ts, cpBtn, bubble);
    } else {
        row.append(bubble, cpBtn, ts);
    }
    row.dataset.type = file?(file.type.startsWith("image")?"image":"file"):"text";

    bubbleList.appendChild(row);
    msgs.set( hashCode(text+side), row );
    setTimeout(() => {
        chatStream.scrollTop = chatStream.scrollHeight+200;
    }, 100);
    return row;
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
    } catch( e ) {
        console.log( "ERROR JOINING ROOM", e );
        alert( "ERRO JOINING ROOM" );
    }

    textAction = room.makeAction("text");

    room.onUserJoin(({userId}) => {
        peers.add(userId);
        updatePeersUi();
        SonicFX.success();
    });

    room.onUserLeave(({userId}) => {
        peers.delete(userId);
        updatePeersUi();
        SonicFX.click();
    });
    
    room.onError( err => {
        if ( err.code == "room-full" ) {
            appendBubble( `The room with code **${activeCode}** is out of capacity. Please create a new room.`, "sent" );            
        } else {
            appendBubble( JSON.stringify( err ), "sent" );            
        }
    });
    
    textAction.onReceiveProgress( (prog, {metadata}) => {
        console.log( "PROGRESS", prog, metadata );
        if ( prog == 1 ) {
            let el = msgs.get( hashCode(metadata.name+"receive") );
            el?.remove();
            return;
        }
        appendBubble( metadata.name, "receive", null, prog );
        return true;
    });
    
    textAction.onMessage((payload, d) => {
        console.log( "MESSAGE", payload, d );
        if (typeof payload === "string" && payload.trim()) {
            appendBubble(payload, "received");
        } else {
            const blob = new Blob([payload], {type: d.metadata.type});
            const myFile = new File([blob], d.metadata.name, {
              type: blob.type,
              lastModified: Date.now(),
            });
            console.log( "F_TYPE", blob.type );
            sendFile( myFile, "received", true );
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
    appendBubble(val, "sent");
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
    appendBubble( m );
    textAction.send( m );
}

async function sendFile( f, type, dontsend ) {
    if ( f.size/(1024*1024) > ALLOWED_FILE_SIZE ) {
        sendAllowedLimitError( [f] );
        return;
    }
    try {
        let size = f.size/(1024*1024) < 1?Math.round(f.size/1024)+"KB":Math.round(f.size/(1024*1024))+"MB";
        let fname = randomCode()+"-"+f.name;
        const row = appendBubble( fname, (type || "sent"), f );
        if ( !dontsend ) {
            await textAction.send( f, {
                metadata: { name:fname, type: f.type, size: f.size },
                onProgress: p => {
                    //console.log( "CHECK PROF", p );
                    row.querySelector(".bubble").dataset.progress = p*100;
                    row.querySelector(".file-link").dataset.progress = p*100;
                    if ( p == 1 ) {
                        row.querySelector(".bubble").dataset.progress = 0;
                        row.querySelector(".file-link").dataset.progress = 0;
                    }
                }
            });
        
        }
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
