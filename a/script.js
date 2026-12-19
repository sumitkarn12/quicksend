const ALLOWED_FILE_SIZE = 25;
const REMOVE_UNDO_TIMEOUT = 10;
const ALLOWED_MAX_CONNECTION = 4;
const APP_ID = "quicktext.p2p.v1";
const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const gebi = ( id ) => document.getElementById( id );
const qs = ( str ) => document.querySelector( str );
const qsa = ( str ) => document.querySelectorAll( str );
const roomInput = gebi("roomInput");
const joinBtn = gebi("joinBtn");
const newRoomBtn = gebi("newRoomBtn");
const qrImg = gebi("qrImg");
const showJoinOptions = gebi("show-join-options");
const peerTag = gebi("peerTag");
const peerCount = gebi("peerCount");
const chatStream = gebi("chatStream");
const bubbleList = gebi("bubbleList");
const emptyNotice = gebi("emptyNotice");
const emptyChatbox = gebi("emptyChatbox");
const toggleSound = gebi("toggle-sound");
const msgInput = gebi("msgInput");
const fileInput = gebi("fileInput");
const sendBtn = gebi("sendBtn");
const attachmentBtn = gebi("attachmentBtn");
const composerEL = gebi("composer");

let joinRoomFn = null;
let room = null;
let textAction = null;
let activeCode = "";
let profile = null;
const peers = new Set();
const msgs = new Map();
const fileStore = [];

const bubbleGroup = (() => {
    let group = null;
    let userId = null;
    function c() {
        let content = ce({ classes: "bubble-content is-flex is-flex-direction-column is-flex-grow-1" });
        group = ce({
            classes: "bubble-group is-flex is-align-items-flex-end is-gap-1"+(userId === profile.userId?" is-flex-direction-row-reverse message-sent":"message-recieved"),
            id: randomCode().toLowerCase(),
            el: content
        });
        group.dataset.user = userId.slice(-5).toLowerCase();
        if ( profile.userId !== userId ) {
            group.prepend( getUserAvatar( userId ) );
        }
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
    function ts( t ) {
        const ts = ce({ classes: "bubble-ts", text:  t || (new Date()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true }) });
        return ts;
    }
    return {
        text(o) {
            const content = ce({
                classes: `bubble content py-2 px-5 msg-text notification is-primary mb-0 ${isJumboEmoji( o.text )?"jumbo-emoji":""}`,
                html: isJumboEmoji( o.text )?DOMPurify.sanitize( o.text.replaceAll(/\s+/gi, "") ):DOMPurify.sanitize( marked.parse( o.text ) )
            });
            content.dataset.progress = (o.progress || 0) *100;
            const cpIcon = ce({ tag: "span", classes: "ms-icon", text: "content_copy" });
            const cpBtn = ce({ tag: "button", classes: "bubble-btn button is-small is-rounded p-1", el: cpIcon });
            cpBtn.addEventListener("click", async () => {
                await copySafe(o.text);
                cpIcon.textContent = "check";
                setTimeout(() => (cpIcon.textContent = "content_copy"), 1000);
            });
            let row = baseEL( o );
            row.append( content, cpBtn, ts( o.timestamp ) );
            row.dataset.type = "text";
            msgs.set( hashCode(o.text+o.isSent), row );
            return row;
        },
        image(o) {
            fileStore.push( o );
            let ext = o.file.name.split(".");
            ext = ext[ext.length-1];

            const blob = new Blob([o.file], { type: o.file.type });
            let caption = ce({ tag: "p", classes: "caption", text: o.file.name });
            const img = ce({ tag: "img", classes: "images bubble-img" });
            img.setAttribute("alt", o.file.name);

            const a = ce({ tag: "a", classes: "is-relative file-link is-clipped", el: [img, caption] });
            a.href = URL.createObjectURL( blob );
            a.dataset.size = o.size;
            a.dataset.progress = (o.progress || 0) *100;
            a.download = o.file.name;            
            img.src = o.file.type.startsWith("image")?a.href:"https://placehold.co/200x200/EEE/31343C?font=playfair-display&text="+ext.slice(0, 5);

            let row = baseEL( o );
            row.append( a, ts( o.timestamp ) );
            row.dataset.type = "image";
            msgs.set( hashCode(o.file.name+o.isSent), row );
            return row;
        }
    };
})();

function ce( o ) {
    const el = document.createElement( o.tag || "div" );
    if ( o.classes ) el.className = o.classes;
    el.id  = o.id || crypto.randomUUID();
    if ( o.text ) el.textContent = o.text;
    if ( o.html ) el.innerHTML = o.html;
    if( o.el ) {
        if ( Array.isArray(o.el) ) o.el.forEach( e => el.append( e ) );
        else el.append( o.el );
    }
    return el;
}

function getUserAvatar( userId ) {
    let avatar = ce({ tag: "img", classes: "bubble-avatar is-skeleton" });
    avatar.src = `https://narkis.ai/api/avatar?seed=${hashCode(userId.slice(-5))}&size=32`;
    //avatar.src = `https://i.pravatar.cc/50?u=${userId}`;
    avatar.setAttribute("alt",  userId);
    avatar.addEventListener("load", e => e.target.classList.remove("is-skeleton") );
    return avatar;
}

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
        const ta = ce({ tag: "textarea" });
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

function getQr( get_url_only ) {
    const target = shareUrl(activeCode);
    const params = new URLSearchParams({ data: target, size: "220x220", margin: "8" });
    const qrURL = `https://api.qrserver.com/v1/create-qr-code/?${params.toString()}`;
    if ( get_url_only ) return qrURL;
}

function updatePeersUi() {
    const bw = qs("#bubbleWrapper");
    peerCount.textContent = peers.size == 0?`Only you`:`You and ${peers.size} more`;
    peerTag.className = peers.size > 0 ? "tag is-success is-rounded mb-0" : "tag is-warning is-rounded mb-0";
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

    if (!joinRoomFn) {
        const mod = await import("https://esm.run/trystero");
        joinRoomFn = mod.joinRoom;
    }
    
    try {
        room = joinRoomFn({ appId: APP_ID, maxUsers: ALLOWED_MAX_CONNECTION }, target);
        profile = await room.getSelf();
        qs("#user-avatar").innerHTML = "";
        qs("#user-avatar").append( getUserAvatar( profile.userId ) );
        showJoinOptions.click();
        qs("#ctx-menu").classList.remove("is-active");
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
    if ( peers.size > 0 )
        textAction.send(val);
    bubbleEL.text({ text: val, isSent: true, userId: profile.userId, progress: 0, id: cleanCode( randomCode() ) });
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
    if ( f.size/(1024*1024) > ALLOWED_FILE_SIZE ) {
        sendAllowedLimitError( [f] );
        return;
    }
    try {
        let size = f.size/(1024*1024) < 1?Math.round(f.size/1024)+"KB":Math.round(f.size/(1024*1024))+"MB";
        let row = bubbleEL.image({ file: f, isSent: true, size: size, userId: profile.userId, progress: 0, id: randomCode() });
        if ( peers.size == 0 ) return;
        await textAction.send( f, {
            metadata: { name:f.name, type: f.type, size: f.size },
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

qs("#ctx-menu").addEventListener("click", ev =>  ev.currentTarget.classList.toggle("is-active") );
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
    setTimeout(() => {
        bubbleEL.text({
            text: `Scan the below QR code\n\n![Scan to join](${getQr( true )})`,
            progress: 0, userId: "tuffy", isSent: false
        });
    }, 500*1);
    setTimeout(() => {
        bubbleEL.text({
            text: `Open the link mentioned below in another device\n\n[${location.href}](${location.href})`,
            progress: 0, userId: "tuffy", isSent: false
        });
    }, 500*2);
    setTimeout(() => {
        bubbleEL.text({
            text: `* Open [${location.origin}](${location.origin})\n* Click **Join Room**\n* Enter the code `+"`"+(new URLSearchParams(location.search)).get("room")+"`\n* Click **Open Room**",
            progress: 0, userId: "tuffy", isSent: false
        });
    }, 500*3);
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

qs("#clearChat").addEventListener( "click", ev => {
    toast("Are you sure?", {
        action: {
            label: "Yes! Clear chat.",
            onClick: f => {
                msgs.clear();
                fileStore.length = 0;
                bubbleList.querySelectorAll(".bubble-group").forEach( e => e.remove() );
                bubbleGroup.reset();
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