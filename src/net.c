// SPDX-License-Identifier: GPL-3.0-or-later
// Bus de sala (docs/netplay.md): junta jugadores y reenvía sus DATA sin mirarlas. Un hilo, poll().
//   Host:      la sala vive aquí. Jugador 0 = el emulador local; 1..3 = otros VH conectados al puerto peer.
//   Invitado:  tubo entre el emulador local y el VH host (todo se reenvía tal cual).
#include "net.h"
#include "util.h"
#include <arpa/inet.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <pthread.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

#define MAXP 4
#define MAXF 65536 // tamaño máximo de una trama (tipo + datos)
enum { CTRL = 1, DATA = 2 };
enum { NONE, HOST, GUEST };

struct conn {
  int fd, joined;
  size_t n;
  char name[32];
  unsigned char buf[4 + MAXF];
};

// ponytail: estado global, un bus por proceso (una sala por VH, como dice el protocolo).
// Envíos bloqueantes: en LAN sobra; con relay (hito 2) un par lento frenaría a todos -> colas por conexión.
static struct conn loc = { -1 }, up = { -1 }, mem[MAXP]; // mem[0] no se usa: el jugador 0 del host es loc
static int role, nmax, peer_port;
static char sys_[16], game[48];

// Vista de la sala para net_status() (otro hilo: el HTTP). El bucle la cambia con mx tomado.
static pthread_mutex_t mx = PTHREAD_MUTEX_INITIALIZER;
static int listening, you = -1, present[MAXP], vmax;
static char names[MAXP][32], room_addr[64], title[64], icon[16]; // título y badge_name de RA del juego (los manda el emulador)

static void view_reset(void) {
  you = -1, vmax = 0, room_addr[0] = title[0] = icon[0] = 0;
  memset(present, 0, sizeof present);
}

static void view_set(int p, const char *name) {
  if(p < 0 || p >= MAXP) return;
  present[p] = 1;
  snprintf(names[p], sizeof names[p], "%s", name);
}

void net_status(char *out, size_t n) {
  pthread_mutex_lock(&mx);
  int k = snprintf(out, n, "{\"listening\":%s,\"role\":\"%s\",\"addr\":\"%s\",\"sys\":\"%s\",\"title\":\"%s\",\"icon\":\"%s\",\"max\":%d,\"you\":%d,\"players\":[",
                   listening ? "true" : "false", role == HOST ? "host" : role == GUEST ? "guest" : "none", room_addr,
                   role ? sys_ : "", title, icon, vmax, you);
  for(int i = 0, first = 1; i < MAXP; i++)
    if(present[i] && k > 0 && (size_t)k < n) {
      k += snprintf(out + k, n - (size_t)k, "%s{\"player\":%d,\"name\":\"%s\"}", first ? "" : ",", i, names[i]);
      first = 0;
    }
  if(k > 0 && (size_t)k < n) snprintf(out + k, n - (size_t)k, "]}");
  pthread_mutex_unlock(&mx);
}

void net_lan_ip(char *out, size_t n) {
  // Un socket UDP "conectado" no manda nada: sólo hace que el sistema elija la interfaz de salida.
  *out = 0;
  int s = socket(AF_INET, SOCK_DGRAM, 0);
  struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons(53) }, me;
  socklen_t len = sizeof me;
  inet_pton(AF_INET, "1.1.1.1", &a.sin_addr);
  if(s >= 0 && !connect(s, (struct sockaddr *)&a, sizeof a) && !getsockname(s, (struct sockaddr *)&me, &len))
    inet_ntop(AF_INET, &me.sin_addr, out, n);
  if(s >= 0) close(s);
}

// ---------- Tramas ----------

static int send_all(int fd, const void *p, size_t n) {
  for(const char *c = p; n;) {
    ssize_t k = send(fd, c, n, 0);
    if(k <= 0) return -1;
    c += k, n -= (size_t)k;
  }
  return 0;
}

static void send_frame(int fd, int type, const void *data, size_t len) {
  if(fd < 0) return;
  unsigned char h[5] = { (len + 1) >> 24, (len + 1) >> 16, (len + 1) >> 8, len + 1, type };
  if(send_all(fd, h, 5) == 0) send_all(fd, data, len); // un fallo se ve al leer (cierre)
}

static void ctrl(int fd, const char *fmt, ...) {
  char js[256];
  va_list ap;
  va_start(ap, fmt);
  int n = vsnprintf(js, sizeof js, fmt, ap);
  va_end(ap);
  send_frame(fd, CTRL, js, n < (int)sizeof js ? (size_t)n : sizeof js - 1);
}

// Número del JSON plano ("k": 3). def si no está.
static int json_int(const char *js, const char *k, int def) {
  char pat[24];
  snprintf(pat, sizeof pat, "\"%s\":", k);
  const char *p = strstr(js, pat);
  return p ? atoi(p + strlen(pat)) : def;
}

static void conn_close(struct conn *c) {
  if(c->fd >= 0) close(c->fd);
  c->fd = -1, c->n = 0, c->joined = 0, c->name[0] = 0;
}

static int listen_on(uint32_t addr, int port) {
  int s = socket(AF_INET, SOCK_STREAM, 0), one = 1;
  struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons(port), .sin_addr.s_addr = htonl(addr) };
  setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
  if(s < 0 || bind(s, (struct sockaddr *)&a, sizeof a) || listen(s, 4)) {
    printf("[vedanet] no se pudo abrir el puerto %d\n", port);
    if(s >= 0) close(s);
    return -1;
  }
  return s;
}

static void nodelay(int fd) {
  int one = 1;
  setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
#ifdef SO_NOSIGPIPE
  setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &one, sizeof one);
#endif
}

// "ip[:puerto]" -> socket conectado, o -1.
static int dial(const char *addr) {
  char host[64];
  int port = peer_port;
  snprintf(host, sizeof host, "%s", addr);
  char *colon = strchr(host, ':');
  if(colon) *colon = 0, port = atoi(colon + 1);
  struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons(port) };
  int s = socket(AF_INET, SOCK_STREAM, 0);
  if(s < 0 || port <= 0 || port > 65535 || inet_pton(AF_INET, host, &a.sin_addr) != 1 || connect(s, (struct sockaddr *)&a, sizeof a)) {
    if(s >= 0) close(s);
    return -1;
  }
  nodelay(s);
  return s;
}

// Lee lo que haya y llama a on() por cada trama completa. -1 = conexión cerrada o trama inválida.
static int pump(struct conn *c, void (*on)(struct conn *, int, unsigned char *, size_t)) {
  ssize_t k = recv(c->fd, c->buf + c->n, sizeof c->buf - c->n, 0);
  if(k <= 0) return -1;
  c->n += (size_t)k;
  while(c->n >= 4) {
    size_t len = (size_t)c->buf[0] << 24 | c->buf[1] << 16 | c->buf[2] << 8 | c->buf[3];
    if(len < 1 || len > MAXF) return -1;
    if(c->n < 4 + len) break;
    int fd = c->fd;
    on(c, c->buf[4], c->buf + 5, len - 1);
    if(c->fd != fd) return 0; // on() la cerró
    memmove(c->buf, c->buf + 4 + len, c->n - 4 - len);
    c->n -= 4 + len;
  }
  return 0;
}

// ---------- Sala (host) ----------

// Título e icono del juego, del host o del "joined" del host. Texto ya escapado para JSON; icono sólo [A-Za-z0-9_.-].
static void room_info(const char *js) {
  char t[64] = "", b[16] = "";
  json_str(js, "title", t, sizeof t), json_str(js, "icon", b, sizeof b);
  json_esc(title, sizeof title, t);
  sanitize(icon, sizeof icon, b);
  vmax = json_int(js, "max", nmax);
}

// DATA de un jugador a todos los demás (loc = jugador 0).
static void broadcast(int from, unsigned char *d, size_t len) {
  d[0] = (unsigned char)from;
  if(from != 0) send_frame(loc.fd, DATA, d, len);
  for(int i = 1; i < MAXP; i++)
    if(i != from && mem[i].joined) send_frame(mem[i].fd, DATA, d, len);
}

static void broadcast_ctrl(int except, const char *js) {
  if(except != 0) send_frame(loc.fd, CTRL, js, strlen(js));
  for(int i = 1; i < MAXP; i++)
    if(i != except && mem[i].joined) send_frame(mem[i].fd, CTRL, js, strlen(js));
}

static void close_room(const char *why) {
  for(int i = 1; i < MAXP; i++) {
    if(mem[i].joined) ctrl(mem[i].fd, "{\"t\":\"closed\",\"why\":\"%s\"}", why);
    conn_close(&mem[i]);
  }
  conn_close(&up);
  role = NONE;
  view_reset();
}

static void member_gone(int i) {
  int was = mem[i].joined;
  conn_close(&mem[i]);
  if(!was) return;
  present[i] = 0;
  char js[48];
  snprintf(js, sizeof js, "{\"t\":\"gone\",\"player\":%d}", i);
  broadcast_ctrl(i, js);
}

static void on_member(struct conn *c, int type, unsigned char *d, size_t len) {
  int i = (int)(c - mem);
  if(type == DATA && c->joined && len >= 1) { broadcast(i, d, len); return; }
  char js[512], s[16] = "", g[48] = "", name[32] = "", esc[64];
  if(type != CTRL || c->joined || len >= sizeof js) { member_gone(i); return; } // sólo se espera el join
  memcpy(js, d, len), js[len] = 0;
  json_str(js, "sys", s, sizeof s), json_str(js, "game", g, sizeof g), json_str(js, "name", name, sizeof name);
  int count = 1;
  for(int j = 1; j < MAXP; j++) count += mem[j].joined;
  const char *why = strcmp(s, sys_) || strcmp(g, game) ? "game" : count >= nmax ? "full" : NULL;
  if(why) { ctrl(c->fd, "{\"t\":\"error\",\"why\":\"%s\"}", why); conn_close(c); return; }
  c->joined = 1;
  json_esc(esc, sizeof esc, name), snprintf(c->name, sizeof c->name, "%s", esc);
  view_set(i, c->name);
  ctrl(c->fd, "{\"t\":\"joined\",\"you\":%d,\"max\":%d,\"title\":\"%s\",\"icon\":\"%s\"}", i, nmax, title, icon);
  // Al nuevo, los que ya estaban; a todos, el nuevo.
  ctrl(c->fd, "{\"t\":\"peer\",\"player\":0,\"name\":\"%s\"}", loc.name);
  for(int j = 1; j < MAXP; j++)
    if(j != i && mem[j].joined) ctrl(c->fd, "{\"t\":\"peer\",\"player\":%d,\"name\":\"%s\"}", j, mem[j].name);
  snprintf(js, sizeof js, "{\"t\":\"peer\",\"player\":%d,\"name\":\"%s\"}", i, c->name);
  broadcast_ctrl(i, js);
}

// ---------- Emulador local ----------

static void on_up(struct conn *c, int type, unsigned char *d, size_t len) {
  (void)c;
  send_frame(loc.fd, type, d, len); // invitado: lo del host, tal cual al emulador
  if(type == CTRL && len < 512) {
    char js[512], t[16] = "";
    memcpy(js, d, len), js[len] = 0;
    char name[32] = "", esc[64];
    json_str(js, "t", t, sizeof t);
    json_str(js, "name", name, sizeof name), json_esc(esc, sizeof esc, name);
    if(!strcmp(t, "joined")) { up.joined = 1; you = json_int(js, "you", -1); view_set(you, loc.name); room_info(js); }
    else if(!strcmp(t, "peer")) view_set(json_int(js, "player", -1), esc);
    else if(!strcmp(t, "gone")) { int p = json_int(js, "player", -1); if(p >= 0 && p < MAXP) present[p] = 0; }
    if(!strcmp(t, "error") || !strcmp(t, "closed")) { conn_close(&up); role = NONE; view_reset(); }
  }
}

static void leave(void) {
  if(role == HOST) close_room("host");
  else if(role == GUEST) { conn_close(&up); role = NONE; view_reset(); }
}

static void on_local(struct conn *c, int type, unsigned char *d, size_t len) {
  (void)c;
  if(type == DATA) {
    if(len < 1) return;
    if(role == HOST) broadcast(0, d, len);
    else if(role == GUEST) send_frame(up.fd, DATA, d, len);
    return;
  }
  char js[512], t[16] = "", name[32] = "";
  if(type != CTRL || len >= sizeof js) { ctrl(loc.fd, "{\"t\":\"error\",\"why\":\"proto\"}"); return; }
  memcpy(js, d, len), js[len] = 0;
  json_str(js, "t", t, sizeof t);
  if(!strcmp(t, "leave")) { leave(); return; }
  if(strcmp(t, "host") && strcmp(t, "join")) { ctrl(loc.fd, "{\"t\":\"error\",\"why\":\"proto\"}"); return; }
  if(role != NONE) { ctrl(loc.fd, "{\"t\":\"error\",\"why\":\"busy\"}"); return; }
  if(!strcmp(t, "host")) {
    char ip[16];
    json_str(js, "sys", sys_, sizeof sys_), json_str(js, "game", game, sizeof game), json_str(js, "name", name, sizeof name);
    json_esc(loc.name, sizeof loc.name, name);
    nmax = json_int(js, "max", 2);
    if(nmax < 2) nmax = 2;
    if(nmax > MAXP) nmax = MAXP;
    room_info(js);
    vmax = nmax;
    role = HOST;
    net_lan_ip(ip, sizeof ip);
    snprintf(room_addr, sizeof room_addr, "%s:%d", ip, peer_port);
    you = 0, view_set(0, loc.name);
    ctrl(loc.fd, "{\"t\":\"room\",\"you\":0,\"addr\":\"%s\"}", room_addr);
    return;
  }
  char addr[64] = "";
  json_str(js, "addr", addr, sizeof addr);
  if((up.fd = dial(addr)) < 0) { ctrl(loc.fd, "{\"t\":\"error\",\"why\":\"net\"}"); return; }
  role = GUEST;
  json_str(js, "sys", sys_, sizeof sys_), json_str(js, "name", name, sizeof name);
  json_esc(loc.name, sizeof loc.name, name);
  snprintf(room_addr, sizeof room_addr, "%s", addr);
  send_frame(up.fd, CTRL, d, len); // el join, tal cual, al host
}

// ---------- Bucle ----------

void net_run(int local_port, int peer_port_) {
  peer_port = peer_port_;
  for(int i = 0; i < MAXP; i++) mem[i].fd = -1;
  int ls = listen_on(INADDR_LOOPBACK, local_port), ps = listen_on(INADDR_ANY, peer_port);
  if(ls < 0 || ps < 0) return;
  listening = 1;
  printf("[vedanet] local 127.0.0.1:%d, peer :%d\n", local_port, peer_port);
  for(;;) {
    struct pollfd p[4 + MAXP];
    struct conn *who[4 + MAXP];
    int n = 0;
    p[n] = (struct pollfd){ ls, POLLIN, 0 }, who[n++] = NULL;
    p[n] = (struct pollfd){ ps, POLLIN, 0 }, who[n++] = NULL;
    if(loc.fd >= 0) p[n] = (struct pollfd){ loc.fd, POLLIN, 0 }, who[n++] = &loc;
    if(up.fd >= 0) p[n] = (struct pollfd){ up.fd, POLLIN, 0 }, who[n++] = &up;
    for(int i = 1; i < MAXP; i++)
      if(mem[i].fd >= 0) p[n] = (struct pollfd){ mem[i].fd, POLLIN, 0 }, who[n++] = &mem[i];
    if(poll(p, (nfds_t)n, -1) < 0) continue;
    pthread_mutex_lock(&mx); // hasta el final de la vuelta: net_status() ve la sala entera, nunca a medias

    if(p[0].revents & POLLIN) { // un emulador; sólo uno a la vez
      int fd = accept(ls, NULL, NULL);
      if(fd >= 0 && loc.fd >= 0) close(fd);
      else if(fd >= 0) { nodelay(fd); loc.fd = fd; }
    }
    if(p[1].revents & POLLIN) { // otro VH: sólo si hay sala y hueco
      int fd = accept(ps, NULL, NULL), slot = 0;
      for(int i = 1; i < MAXP && !slot; i++)
        if(mem[i].fd < 0) slot = i;
      if(fd >= 0 && (role != HOST || !slot)) {
        ctrl(fd, "{\"t\":\"error\",\"why\":\"%s\"}", role != HOST ? "closed" : "full");
        close(fd);
      }
      else if(fd >= 0) { nodelay(fd); mem[slot].fd = fd; mem[slot].n = 0; }
    }
    for(int k = 2; k < n; k++) {
      if(!(p[k].revents & (POLLIN | POLLHUP | POLLERR))) continue;
      struct conn *c = who[k];
      if(c->fd < 0) continue; // cerrada en esta vuelta
      if(c == &loc) {
        if(pump(c, on_local) < 0) { leave(); conn_close(&loc); }
      }
      else if(c == &up) {
        if(up.fd >= 0 && pump(c, on_up) < 0) {
          // Antes de "joined" = no nos dejó entrar (su "error" puede perderse: cerrar con nuestro join sin leer manda RST).
          if(role == GUEST) ctrl(loc.fd, up.joined ? "{\"t\":\"closed\",\"why\":\"host\"}" : "{\"t\":\"error\",\"why\":\"closed\"}");
          conn_close(&up);
          role = NONE;
          view_reset();
        }
      }
      else if(pump(c, on_member) < 0) member_gone((int)(c - mem));
    }
    pthread_mutex_unlock(&mx);
  }
}
