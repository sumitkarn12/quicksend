
const ALLOWED_FILE_SIZE = 25;
const REMOVE_UNDO_TIMEOUT = 10;
const ALLOWED_MAX_CONNECTION = 4;
const APP_ID = "quicktext.p2p.v1";
const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const roomInput = document.getElementById("roomInput");
const joinBtn = document.getElementById("joinBtn");
const newRoomBtn = document.getElementById("newRoomBtn");
const qrImg = document.getElementById("qrImg");
const showJoinOptions = document.getElementById("show-join-options");
const peerTag = document.getElementById("peerTag");
const peerCount = document.getElementById("peerCount");
const chatStream = document.getElementById("chatStream");
const bubbleList = document.getElementById("bubbleList");
const emptyNotice = document.getElementById("emptyNotice");
const emptyChatbox = document.getElementById("emptyChatbox");
const toggleSound = document.getElementById("toggle-sound");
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
const msgs = new Map();
const removingMsgs = new Map();
const bubbleGroup = (() => {
    let group = null;
    let userId = null;
    function c() {
        group = document.createElement("div");
        group.classList.add("bubble-group", "is-flex", "is-align-items-flex-end", "is-gap-1");
        group.id = randomCode().toLowerCase();
        group.dataset.user = userId.slice(-5).toLowerCase();
        let content = document.createElement("div");
        content.classList.add("bubble-content", "is-flex", "is-flex-direction-column", "is-flex-grow-1");
        let avatar = document.createElement("img");
        avatar.src = `https://narkis.ai/api/avatar?seed=${hashCode(userId.slice(-5))}&size=62`;
        //avatar.src = `https://i.pravatar.cc/50?u=${userId}`;
        avatar.setAttribute("alt",  userId);
        avatar.classList.add("bubble-avatar", "skeleton-img");
        avatar.addEventListener("load", e => e.target.classList.remove("skeleton-img") );
        if ( profile.userId === userId ) {
            group.classList.add("is-flex-direction-row-reverse");
        }
        group.append( avatar, content );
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
        },
        reset() {
            userId = null;
            group = null;
        }
    };
})();
const bubbleEL = (function() {
    let idx = 0;
    const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
    const emojiRegex = /^\p{Extended_Pictographic}/u;
    function baseEL( o ) {
        const row = document.createElement("div");
        row.dataset.id = String(++idx);
        row.className = `bubble-row is-flex is-align-items-center is-gap-1 ${o.isSent ? "bubble-right scale-up-br" : "bubble-left scale-up-bl"}`;
        if (o.isSent)
            row.classList.add("is-flex-direction-row-reverse");
        let b = bubbleGroup.get( o.userId );
        b.querySelector(".bubble-content").append( row );
        setTimeout(() => row.scrollIntoView({ block: "end"}), 500);
        return row;
    }
    function isJumboEmoji(text, maxEmojis = 3) {
      const trimmed = text.trim();
      if (!trimmed) return false;

      // Split into visual graphemes and ignore spaces between emojis
      const graphemes = [...segmenter.segment(trimmed)]
        .map(item => item.segment)
        .filter(char => char.trim() !== "");

      if (graphemes.length === 0 || graphemes.length > maxEmojis) {
        return false;
      }

      return graphemes.every(char => emojiRegex.test(char));
    }
    function copyEL() {
        const cpBtn = document.createElement("button");
        cpBtn.type = "button";
        cpBtn.className = "bubble-btn button is-small is-rounded p-1";
        const cpIcon = document.createElement("span");
        cpIcon.className = "ms-icon";
        cpIcon.style.fontSize = "1rem";
        cpIcon.textContent = "content_copy";
        cpBtn.appendChild(cpIcon);
        return cpBtn;
    }
    function removeEL() {
        const remBtn = document.createElement("button");
        remBtn.type = "button";
        remBtn.className = "bubble-btn button is-small is-rounded p-1";
        const cpIcon = document.createElement("span");
        cpIcon.className = "ms-icon";
        cpIcon.style.fontSize = "1rem";
        cpIcon.textContent = "delete";
        remBtn.appendChild(cpIcon);
            remBtn.addEventListener("click", ( e ) => {
                let el = e.currentTarget.closest( ".bubble-row" );
                el.classList.add("removing");
                let elId = el.dataset.id;
                if ( removingMsgs.has( elId ) ) {
                    let a = removingMsgs.get( elId );
                    clearTimeout( a._t );
                    a.el.classList.remove("removing");
                    removingMsgs.delete( elId );
                    cpIcon.textContent = "delete";
                    console.log( "Not Removing", elId, removingMsgs );
                    return;                    
                }
                cpIcon.textContent = "undo";
                let _t = setTimeout(() => {
                    let rows = el.parentElement.children;
                    console.log( "SIBLINGS", rows, rows.length );
                    if ( rows.length <= 1 ) {
                        let grp = el.closest(".bubble-group");
                        let currentGroup = bubbleGroup.get( bubbleGroup.currentUser() );
                        if ( grp == currentGroup ) bubbleGroup.reset();
                        grp.remove();
                    } else el.remove();
                    removingMsgs.delete( elId );
                    console.log( "Removed", el.id, removingMsgs );
                }, REMOVE_UNDO_TIMEOUT * 1000 );
                removingMsgs.set( elId, { el, _t });
                console.log( "Removing", elId, removingMsgs );
            });

        return remBtn;
    }
    return {
        text(o) {
            const content = document.createElement("div");
            content.className = `bubble content py-2 px-5 msg-text notification is-primary mb-0`;
            content.dataset.progress = (o.progress || 0) *100;
            if ( isJumboEmoji( o.text ) ) {
                content.innerHTML = DOMPurify.sanitize( o.text.replaceAll(/\s+/gi, "") );
                content.classList.add( "jumbo-emoji" );
            } else {
                content.innerHTML = DOMPurify.sanitize( marked.parse( o.text ) );
            }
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
            let remBtn = removeEL();
            let row = baseEL( o );
            row.append( content, cpBtn, remBtn, ts );
            row.dataset.type = "text";
            msgs.set( hashCode(o.text+o.isSent), row );
            return row;
        },
        image(o) {
            console.log( "IMAGE", o );
            let ext = o.file.name.split(".");
            ext = ext[ext.length-1];

            const a = document.createElement("a");
            a.dataset.size = o.size;
            a.classList.add("is-relative", "file-link", "is-clipped");
            const blob = new Blob([o.file], { type: o.file.type });
            a.href = URL.createObjectURL( blob );
            a.download = o.file.name;
            const img = document.createElement("img");
            img.classList.add("image", "bubble-img");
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
            row.append( a, removeEL(), ts );
            row.dataset.type = "image";
            msgs.set( hashCode(o.file.name+o.isSent), row );
            return row;
        }
    };
})();

function cleanCode(val) {
    return (val || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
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

function refreshQr( get_url_only ) {
    const target = shareUrl(activeCode);
    const params = new URLSearchParams({ data: target, size: "220x220", margin: "8" });
    const qrURL = `https://api.qrserver.com/v1/create-qr-code/?${params.toString()}`;
    if ( get_url_only ) return qrURL;
    document.querySelector(`#emptyNotice .qr-frame img`).src = qrURL;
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
    let target = cleanCode(code);
    if (target.length !== 5) {
        toast.error( `Invalid room code: '${target}' Creating room with a random code.`);
        target = randomCode();
    }
    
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
        toast.error( "ERROR JOINING ROOM" );
    }   

    textAction = room.makeAction("text");

    room.onUserJoin(({userId}) => {
        peers.add(userId);
        updatePeersUi();
        SonicFX.success();
        bubbleEL.text({ text: `Joined`, progress: 0, isSent: false, userId: userId });
    });

    room.onUserLeave(({userId}) => {
        peers.delete(userId);
        updatePeersUi();
        SonicFX.click();
        bubbleEL.text({ text: `Left`, progress: 0, isSent: false, userId: userId });
    });
    
    room.onError( err => {
        if ( err.code == "room-full" ) {
            toast.error( `The room with code '${activeCode}' is out of capacity. Please create a new room.` );
            connectRoom( cleanCode( randomCode ) );
        } else if ( err.code == "peer-connect-failed" ) {
            console.log( "ERROR: [peer-connect-failed]: ", err );
        } else {
            toast.error( JSON.stringify( err ) );
        }
    });
    
    textAction.onMessage((payload, d) => {
        if (typeof payload === "string" && payload.trim()) {
            bubbleEL.text({ text: payload, isSent: false, userId: d.userId, progress: 0 });
        } else {
            const blob = new Blob([payload], {type: d.metadata.type});
            const myFile = new File([blob], d.metadata.name, { type: blob.type, lastModified: Date.now() });
            let size = myFile.size/(1024*1024) < 1?Math.round(myFile.size/1024)+"KB":Math.round(myFile.size/(1024*1024))+"MB";
            let row = bubbleEL.image({ file: myFile, isSent: false, size: size, userId: d.userId, progress: 0 });
        }
        SonicFX.unlock();
    });

    updatePeersUi();
    room.ready.catch( err => {
        console.log( "ERROR JOINING ROOM", err );
        toast.error( "ERROR JOINING ROOM-READY -- "+JSON.parse(err) );
    }).finally( () => {
        joinBtn.classList.remove("is-loading");
    });
}

function sendCurrentText() {
    const val = msgInput.value.trim();
    if (!val || !textAction) return;
    textAction.send(val);
    bubbleEL.text({ text: val, isSent: true, userId: profile.userId, progress: 0 });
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

document.querySelector("#ctx-menu").addEventListener("click", ev =>  ev.currentTarget.classList.toggle("is-active") );
toggleSound.addEventListener("click", (ev) => {
    let tmp = ev.currentTarget.textContent;
    if ( tmp == "Turn OFF sound" ) {
        SonicFX.setMute( true );
        ev.currentTarget.textContent = "Turn ON sound";
        localStorage.setItem( "is-mute", 1 );
        toast.success( "Sound is OFF" );
    } else {
        SonicFX.setMute( false );
        localStorage.setItem( "is-mute", 0 );
        ev.currentTarget.textContent = "Turn OFF sound";
        toast.success( "Sound is ON" );
    }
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
showJoinOptions.addEventListener( "click", ev => {
    bubbleEL.text({
        text: `**Choose one of the below to join this room**`,
        progress: 0, userId: "tuffy", isSent: false
    });
    bubbleEL.text({
        text: `Scan the below QR code\n\n![Scan to join](${refreshQr( true )})`,
        progress: 0, userId: "tuffy", isSent: false
    });
    bubbleEL.text({
        text: `Open the link mentioned below in another device\n\n[${location.href}](${location.href})`,
        progress: 0, userId: "tuffy", isSent: false
    });
    bubbleEL.text({
        text: `* Open [${location.origin}](${location.origin})\n* Click **Join Room**\n* Enter the code `+"`"+(new URLSearchParams(location.search)).get("room")+"`\n* Click **Open Room**",
        progress: 0, userId: "tuffy", isSent: false
    });
});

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
document.querySelector("#clearChat").addEventListener( "click", ev => {
    toast("Are you sure?", {
        action: {
            label: "Yes! Clear chat.",
            onClick: f => {
                msgs.clear();
                bubbleList.querySelectorAll(".bubble-group").forEach( e => e.remove() );
                toast.info("Chat cleared");
            }
        }
    });
});

const initialCode = cleanCode(new URLSearchParams(window.location.search).get("room")) || randomCode();
connectRoom(initialCode);

toast.configure({ closeButton: true, progressBar: true, position: "top-center", richColors: true });
if (localStorage.getItem( "is-mute" ) ==  "1") {
    SonicFX.setMute( true );
    toggleSound.textContent = "Turn ON sound";
    toast.info("Sound is off");
}
