# Prueba el bus de sala (src/net.c, docs/netplay.md) sin consola: dos vedanet en esta máquina
# (A hostea, B se une) y dos "emuladores" falsos que hacen lo que haría GB5.
#   python3 tests/net_test.py build/vedanet     (o make net-test)
import json, socket, struct, subprocess, sys, time

BIN = sys.argv[1]
CTRL, DATA = 1, 2


def send(s, t, data):
    s.sendall(struct.pack('>IB', len(data) + 1, t) + data)


def recv(s):
    def exact(n):
        b = b''
        while len(b) < n:
            c = s.recv(n - len(b))
            if not c: raise EOFError('cerrado')
            b += c
        return b
    n, t = struct.unpack('>IB', exact(5))
    d = exact(n - 1)
    return (t, json.loads(d)) if t == CTRL else (t, d)


def emu(port):
    for _ in range(50):
        try:
            s = socket.create_connection(('127.0.0.1', port), timeout=3)
            s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            return s
        except OSError:
            time.sleep(0.05)
    raise SystemExit(f'no conecta a {port}')


def expect(s, want):
    t, d = recv(s)
    assert t == CTRL and all(d.get(k) == v for k, v in want.items()), f'esperaba {want}, llegó {d}'
    return d


procs = [subprocess.Popen([BIN, '-l', str(l), '-p', str(p)], stdout=subprocess.DEVNULL) for l, p in ((18046, 18047), (28046, 28047))]
try:
    a, b = emu(18046), emu(28046)
    ctl = lambda s, **m: send(s, CTRL, json.dumps(m).encode())

    # A hostea; B con otro juego -> error; B con el mismo -> entra.
    ctl(a, t='host', sys='gb', game='abc', max=2, name='Ana', title='Pokémon Rojo', icon='012345')
    expect(a, {'t': 'room', 'you': 0})
    ctl(b, t='join', addr='127.0.0.1:18047', sys='gb', game='otro', name='Leo')
    expect(b, {'t': 'error', 'why': 'game'})
    ctl(b, t='join', addr='127.0.0.1:18047', sys='gb', game='abc', name='Leo')
    expect(b, {'t': 'joined', 'you': 1, 'max': 2, 'title': 'Pokémon Rojo', 'icon': '012345'})
    expect(b, {'t': 'peer', 'player': 0, 'name': 'Ana'})
    expect(a, {'t': 'peer', 'player': 1, 'name': 'Leo'})

    # Lockstep falso: cada uno manda 100 frames de teclas; el otro los recibe en orden, con el número de quien los mandó.
    for f in range(100):
        send(a, DATA, b'\xff' + struct.pack('>IH', f, f & 0xff))
        send(b, DATA, b'\x07' + struct.pack('>IH', f, 0x100 | f & 0xff))  # el byte de jugador lo pone VH
    for s, who, base in ((b, 0, 0), (a, 1, 0x100)):
        for f in range(100):
            t, d = recv(s)
            assert t == DATA and d[0] == who and struct.unpack('>IH', d[1:]) == (f, base | f & 0xff), (who, f, d)

    # Un bloque grande (como una partida de 32 KiB) llega entero.
    blob = bytes(range(256)) * 128
    send(b, DATA, b'\x00' + blob)
    t, d = recv(a)
    assert t == DATA and d[0] == 1 and d[1:] == blob

    # B sale -> A lo ve; A cierra la sala -> el nuevo intento de B falla.
    ctl(b, t='leave')
    expect(a, {'t': 'gone', 'player': 1})
    ctl(a, t='leave')
    time.sleep(0.1)
    ctl(b, t='join', addr='127.0.0.1:18047', sys='gb', game='abc', name='Leo')
    expect(b, {'t': 'error', 'why': 'closed'})
    print('net ok')
finally:
    for p in procs: p.kill()
