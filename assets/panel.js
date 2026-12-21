"use strict";

const $ = id => document.getElementById(id);
const demo = document.body.dataset.demo === "true";
const number = n => (n || 0).toLocaleString("en-US");
const text = (id, value) => { $(id).textContent = value; };
const selection = {source: "", dest: ""};
let settings = {}, channels = [], loginState, picking;
let connected = false, running = false, busy = false, stopping = false;
let loading = false, estimating = false, stream, previous = {}, timer, revision = 0;

async function api(path, data) {
  const response = await fetch("/api/" + path, data === undefined ? {} : {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(data)
  });
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("The panel is unavailable. Check the server and try again.");
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Request failed.");
  return result;
}

function controls() {
  const locked = running || busy || loading;
  $("source").disabled = $("dest").disabled = $("refresh").disabled = locked;
  $("largest").disabled = locked;
  $("estimate").disabled = locked || estimating || !selection.source;
  $("settings").disabled = running || busy;
  $("connect").disabled = busy;
  $("start").hidden = !connected || running;
  $("start").disabled = locked || !selection.source || !selection.dest || selection.source === selection.dest;
  $("stop").hidden = !running;
  $("stop").disabled = stopping || busy;
  $("clear").disabled = !$("log").childElementCount;
  if (!running && !previous.status) {
    text("hint", selection.source && selection.dest
      ? "Ready to copy history and watch for new posts."
      : "Choose two channels to start a transfer.");
  }
}

function log(message, kind = "") {
  const item = document.createElement("li");
  const time = document.createElement("time");
  time.textContent = new Date().toLocaleTimeString("en-GB");
  item.className = kind;
  item.append(message, time);
  $("log").prepend(item);
  if ($("log").childElementCount > 200) $("log").lastChild.remove();
  $("empty").hidden = true;
  $("clear").disabled = false;
}

$("clear").onclick = () => {
  $("log").replaceChildren();
  $("empty").hidden = false;
  controls();
};

document.querySelectorAll("[data-close]").forEach(button => {
  button.onclick = () => button.closest("dialog").close();
});

// Use text nodes for all channel names, usernames, filenames and server errors.
function describe(button, channel) {
  const avatar = button.querySelector(".avatar");
  const name = channel.title || String(channel.id);
  const image = new Image(44, 44);
  image.alt = "";
  image.loading = "lazy";
  image.src = channel.avatar;
  avatar.replaceChildren(image);
  button.querySelector("strong").textContent = name;
  button.querySelector("small").textContent = [
    channel.username ? "@" + channel.username : "Private",
    channel.members != null ? number(channel.members) + " members" : "ID " + channel.id
  ].join(" · ");
}

const emptyAvatars = {};
for (const key of Object.keys(selection)) {
  emptyAvatars[key] = $(key).firstElementChild.cloneNode(true);
  $(key).onclick = () => {
    picking = key;
    text("pickTitle", key === "source" ? "Choose source" : "Choose destination");
    $("search").value = "";
    filterChannels();
    $("picker").showModal();
  };
}

function select(key, id) {
  const channel = channels.find(c => String(c.id) === String(id));
  selection[key] = channel ? String(channel.id) : "";
  if (channel) describe($(key), channel);
  else {
    $(key).firstElementChild.replaceWith(emptyAvatars[key].cloneNode(true));
    text(key + "Name", "Choose channel");
    $(key).querySelector("small").textContent = "";
  }
  controls();
}

function filterChannels() {
  const query = $("search").value.trim().toLowerCase();
  const other = selection[picking === "source" ? "dest" : "source"];
  const list = $("channels");
  list.replaceChildren();
  for (const c of channels) {
    if (![c.title, "@" + (c.username || ""), String(c.id)].some(s => s.toLowerCase().includes(query))) continue;
    const button = document.createElement("button");
    button.className = "channel";
    button.dataset.id = c.id;
    button.disabled = String(c.id) === other;
    button.innerHTML = '<span class="avatar"></span><span class="identity"><strong></strong><small></small></span>';
    describe(button, c);
    button.onclick = () => {
      select(picking, c.id);
      $("picker").close();
      text("error", "");
    };
    list.append(button);
  }
  if (!list.childElementCount) list.textContent = "No matching channels.";
}

$("search").oninput = filterChannels;
$("search").onkeydown = event => {
  if (event.key === "Enter") {
    event.preventDefault();
    $("channels").querySelector("button:enabled")?.click();
  }
};

async function loadChannels(restore = true) {
  loading = true;
  controls();
  try {
    const data = await api("channels");
    channels = data.channels;
    for (const key of Object.keys(selection)) select(key, restore ? data[key] : selection[key]);
    if (!channels.length) throw new Error("No channels found. Join a channel and refresh the list.");
    log(number(channels.length) + " channels loaded");
    text("error", "");
  } catch (e) {
    text("error", e.message);
  } finally {
    loading = false;
    controls();
  }
}

$("refresh").onclick = () => loadChannels(false);
$("estimate").onclick = async () => {
  const id = selection.source;
  estimating = true;
  controls();
  $("estimate").querySelector("span").textContent = "Scanning…";
  try {
    const result = await api("channel/size?channel_id=" + encodeURIComponent(id));
    if (selection.source !== id || running) return;
    text("sizeTitle", $("sourceName").textContent);
    text("sizeSummary", number(result.total_messages) + " messages · " + result.total_media_size_human + " of media");
    $("breakdown").replaceChildren();
    for (const [type, info] of Object.entries(result.breakdown)) {
      const row = $("breakdown").insertRow();
      for (const value of [type.replaceAll("_", " "), number(info.count), info.size_human]) {
        row.insertCell().textContent = value;
      }
    }
    $("sizeDialog").showModal();
    log("Estimated " + result.total_media_size_human + " of media");
  } catch (e) {
    text("error", e.message);
  } finally {
    estimating = false;
    $("estimate").querySelector("span").textContent = "Estimate size";
    controls();
  }
};

const states = {
  idle: ["Idle", "", "Choose two channels to start a transfer."],
  running: ["Cloning", "blue", "Copying channel history. New posts will sync automatically."],
  watching: ["Live sync", "green", "History processed. Watching for new posts."],
  stopped: ["Stopped", "", "Transfer stopped. Your tracker keeps the copied message IDs."],
  completed: ["Complete", "green", "Transfer complete."],
  failed: ["Message failed", "red", "Check activity for the latest error."],
  error: ["Error", "red", "Transfer interrupted. Check activity for details."],
  retrying: ["Retrying", "blue", "Retrying a message."],
  flood_wait: ["Rate limited", "blue", "Waiting for Telegram to allow the next request."]
};

function progress(stats) {
  const state = stats.status || "idle";
  const [label, color, hint] = states[state] || states.running;
  text("state", stopping && running ? "Stopping…" : label);
  $("state").dataset.color = color;
  const pct = stats.total ? Math.min(100, Math.round(stats.processed / stats.total * 100)) : 0;
  text("percent", pct + "%");
  $("meter").value = pct;
  text("processed", number(stats.processed) + " / " + number(stats.total) + " messages");
  for (const key of ["cloned", "skipped", "failed"]) text(key, number(stats[key]));
  text("over", number(stats.skipped_over_limit));
  const file = stats.file_progress;
  $("file").hidden = !file?.total || !running || state !== "running";
  $("hint").hidden = !$("file").hidden;
  text("hint", stats.error || hint);
  if (!$("file").hidden) {
    text("filename", file.filename || "Media");
    text("phase", file.phase === "uploading" ? "Uploading" : "Downloading");
    text("speed", file.speed_human || "");
    text("bytes", file.current_human + " / " + file.total_human);
    $("fileMeter").value = 100 * file.current / file.total;
  }

  if (state !== previous.status && state !== "idle") {
    log(stats.error || label, color === "red" ? "fail" : "success");
  }
  if (stats.last_error_at && stats.last_error_at !== previous.last_error_at) {
    const wait = stats.last_error_wait ? " · retry in " + Math.ceil(stats.last_error_wait) + "s" : "";
    log("Message #" + stats.last_error_msg_id + ", attempt " + stats.last_error_attempt + " · " + stats.last_error + wait, "fail");
  }
  if (stats.last_skip_at && stats.last_skip_at !== previous.last_skip_at) {
    log("Over limit · " + (stats.last_skip_filename || "#" + stats.last_skip_msg_id) +
      " (" + stats.last_skip_size_human + " > " + stats.last_skip_limit_human + ")", "warn");
  }
  if (file && (previous.file_progress?.filename !== file.filename || previous.file_progress?.phase !== file.phase)) {
    log((file.phase === "uploading" ? "Uploading " : "Downloading ") + (file.filename || "media"));
  }
  if (previous.processed != null && stats.processed > previous.processed && !file) {
    if (stats.skipped > previous.skipped) log("Skipped previously copied messages", "warn");
  }
  const copied = stats.cloned - (previous.cloned || 0);
  if (copied > 0 && !file && previous.status) {
    log(copied === 1 ? "Copied message #" + stats.current_msg : number(copied) + " messages copied", "success");
  }
  previous = stats;
}

function closeStream() {
  stream?.close();
  stream = null;
}

function listen() {
  if (stream || document.hidden) return;
  stream = new EventSource("/api/clone/progress");
  stream.onmessage = event => {
    const stats = JSON.parse(event.data);
    if (stats.heartbeat) return;
    progress(stats);
    if (["completed", "stopped", "error"].includes(stats.status)) {
      closeStream();
      sync();
    }
  };
  // EventSource reconnects automatically. Status polling fills gaps.
  stream.onerror = () => log("Reconnecting to live updates…", "warn");
}

async function sync() {
  clearTimeout(timer);
  const version = ++revision;
  try {
    const data = await api("status");
    if (version !== revision) return;
    const wasConnected = connected;
    const wasRunning = running;
    connected = data.logged_in;
    loginState = data.login_state;
    settings = data.settings;
    running = data.job.running;
    if (!running) stopping = false;
    $("workspace").hidden = !connected && !running;
    $("welcome").hidden = connected || running;
    $("tracker").hidden = !connected;
    text("account", data.user?.username ? "@" + data.user.username : data.user?.name || "Disconnected");
    $("settings").setAttribute("aria-label", "Settings · " + $("account").textContent);
    $("profile").dataset.color = connected ? "green" : "";
    $("portrait").hidden = !data.user?.avatar;
    if (data.user?.avatar && $("portrait").getAttribute("src") !== data.user.avatar) {
      $("portrait").src = data.user.avatar;
    }
    if (!demo) $("connect").firstChild.textContent = loginState ? "Continue sign-in" : "Connect Telegram";
    if ($("error").textContent.endsWith("Retrying…")) text("error", "");
    if (data.tracker) {
      text("total", number(data.tracker.total_cloned));
      text("lastRun", data.tracker.last_run ? "Last copy " + new Date(data.tracker.last_run).toLocaleString() : "");
    } else {
      text("total", "—");
      text("lastRun", "Tracker unavailable. Check storage in Settings.");
    }
    if (running && !wasRunning) {
      previous = {};
      if (data.job.largest_first != null) $("largest").checked = data.job.largest_first;
    }
    if (running) {
      if (stream?.readyState !== EventSource.OPEN) progress(data.job.last_stats || {status: "running"});
      listen();
    } else {
      closeStream();
      if (data.job.stats) progress(data.job.stats);
    }
    controls();
    if (connected && (!wasConnected || (running && !wasRunning))) await loadChannels();
  } catch (e) {
    if (version === revision) {
      text("account", "Offline");
      $("settings").setAttribute("aria-label", "Settings · Offline");
      $("profile").dataset.color = "red";
      $("portrait").hidden = true;
      text("error", e.message + " Retrying…");
    }
  } finally {
    if (version === revision && !document.hidden) timer = setTimeout(sync, 8000);
  }
}

async function action(task, messageId = "error") {
  busy = true;
  revision++;
  clearTimeout(timer);
  controls();
  text(messageId, "");
  try {
    await task();
  } catch (e) {
    text(messageId, e.message);
  } finally {
    busy = false;
    controls();
    await sync();
  }
}

$("start").onclick = () => action(async () => {
  await api("clone/start", {...selection, largest_first: $("largest").checked});
  running = true;
  previous = {};
  progress({status: "running"});
  listen();
});
$("stop").onclick = () => action(async () => {
  await api("clone/stop", {});
  stopping = true;
  text("state", "Stopping…");
  log("Stop requested", "warn");
});

function setup() {
  const form = $("settingsForm");
  const inputs = form.elements;
  const login = $("loginForm");
  function storage() {
    const backend = inputs.tracker_backend.value;
    $("sqlite").hidden = backend !== "sqlite";
    $("supabase").hidden = backend !== "supabase";
    inputs.supabase_url.disabled = inputs.supabase_key.disabled = $("supabase").hidden;
    inputs.supabase_url.required = !$("supabase").hidden;
    inputs.supabase_key.required = !$("supabase").hidden && !settings.supabase_key_set;
  }
  inputs.tracker_backend.onchange = storage;
  form.addEventListener("invalid", event => {
    if ($("advanced").contains(event.target)) $("advanced").open = true;
  }, true);
  function step(state) {
    const verifying = ["code", "password"].includes(state);
    form.hidden = verifying;
    login.hidden = !verifying;
    $("codeLabel").hidden = state !== "code";
    $("passwordLabel").hidden = state !== "password";
    login.reset();
    if (verifying) login.elements[state].focus();
    if (state === "phone") {
      text("settingsError", "Enter your phone number and save to receive a login code.");
      inputs.phone.focus();
    }
  }
  $("edit").onclick = () => step(null);
  $("preferences").onclose = () => {
    form.reset();
    login.reset();
  };
  $("settings").onclick = () => {
    text("settingsError", "");
    for (const field of form.querySelectorAll("[name]")) {
      if (field.type === "checkbox") field.checked = !!settings[field.name];
      else field.value = settings[field.name] || "";
      if (field.type === "password") {
        field.placeholder = settings[field.name + "_set"] ? "Leave blank to keep saved value" : "Required";
      }
    }
    inputs.api_hash.required = !settings.api_hash_set;
    $("advanced").open = false;
    storage();
    $("preferences").showModal();
    step(loginState);
  };
  for (const target of [form, login]) {
    target.onsubmit = event => {
      event.preventDefault();
      if (busy) return;
      const button = event.submitter;
      const label = button.textContent;
      button.disabled = true;
      button.textContent = "Connecting…";
      action(async () => {
        const data = Object.fromEntries(new FormData(target));
        for (const input of target.querySelectorAll("[type=checkbox]")) data[input.name] = input.checked;
        const result = await api(target === form ? "settings" : "login", data);
        if (result.settings) {
          settings = result.settings;
          inputs.api_hash.value = inputs.supabase_key.value = "";
          inputs.api_hash.required = !settings.api_hash_set;
          storage();
          connected = false;
        }
        if (result.logged_in) $("preferences").close();
        else step(result.login_state);
      }, "settingsError").finally(() => {
        button.disabled = false;
        button.textContent = label;
      });
    };
  }
}

if (demo) {
  $("settings").onclick = () => $("preferences").showModal();
  $("connect").onclick = () => action(() => api("login", {}));
} else {
  setup();
  $("connect").onclick = () => $("settings").click();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clearTimeout(timer);
    closeStream();
  } else if (!busy) sync();
});
sync();
