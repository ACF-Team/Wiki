-- Base types: metatables, Vector, Angle, VMatrix
local rawtype, getmt, setmt = type, getmetatable, setmetatable
CLIENT, SERVER, MENU_DLL, CLIENT_DLL, GAME_DLL = true, false, false, true, false
VERSION, VERSIONSTR, BRANCH, NIL = 260101, "2026.01.01", "web", nil
jit = {version = "web", os = "Windows", arch = "x64", status = function() return false end, on = function() end, off = function() end, flush = function() end, opt = {start = function() end}}

MISSING = {}
function Missing(what) MISSING[what] = (MISSING[what] or 0) + 1 end

local Meta, NextID = {}, 100
local IDs = {Entity = 9, Vector = 10, Angle = 11, PhysObj = 12, ConVar = 27, Panel = 22, IMaterial = 21, ITexture = 24, VMatrix = 29, Player = 9, Weapon = 9, File = 34, CSoundPatch = 30, IMesh = 28}
function NewType(name, base, track)
	local m = {MetaName = name, MetaID = IDs[name] or NextID, __ud = true}
	if not IDs[name] then NextID = NextID + 1 end
	Meta[name] = m
	m.MetaBaseClass = base
	if base then setmt(m, {__index = base}) end
	m.__index = m
	return m
end
function FindMetaTable(name) return Meta[name] end
function RegisterMetaTable(name, t) t.MetaName, t.MetaID = name, NextID NextID = NextID + 1 Meta[name] = t end
function type(v)
	local t = rawtype(v)
	if t == "table" then local m = getmt(v) if rawtype(m) == "table" and m.__ud then return "userdata" end end
	return t
end
for _, n in ipairs{"CEffectData", "CUserCmd", "CMoveData", "CTakeDamageInfo", "PhysObj", "CLuaEmitter", "CLuaParticle", "CNewParticleEffect", "IRestore", "ISave", "bf_read", "NPC", "Vehicle", "NextBot", "pixelvis_handle_t", "dlight_t", "PhysCollide", "SurfaceInfo", "IVideoWriter", "CLuaLocomotion", "CRecipientFilter", "IGModAudioChannel", "ProjectedTexture", "CNavArea", "CNavLadder", "PathFollower", "Schedule", "Task"} do NewType(n) end

local sqrt, sin, cos, atan2, rad, deg = math.sqrt, math.sin, math.cos, math.atan2, math.rad, math.deg

local V = NewType("Vector")
local A = NewType("Angle")
local M = NewType("VMatrix")
local VKey = {[1] = "x", [2] = "y", [3] = "z"}
V.__index = function(t, k) local m = V[k] if m ~= nil then return m end k = VKey[k] return k and rawget(t, k) end
V.__newindex = function(t, k, v) rawset(t, VKey[k] or k, tonumber(v) or 0) end
local function vec(x, y, z) return setmt({x = x, y = y, z = z}, V) end
function Vector(x, y, z)
	if rawtype(x) == "table" then return vec(x.x, x.y, x.z) end
	if rawtype(x) == "string" and y == nil then local a, b, c = x:match("([-%d%.e]+)%s+([-%d%.e]+)%s+([-%d%.e]+)") return vec(tonumber(a) or 0, tonumber(b) or 0, tonumber(c) or 0) end
	return vec(tonumber(x) or 0, tonumber(y) or 0, tonumber(z) or 0)
end
V.__add = function(a, b) return vec(a.x + b.x, a.y + b.y, a.z + b.z) end
V.__sub = function(a, b) return vec(a.x - b.x, a.y - b.y, a.z - b.z) end
V.__mul = function(a, b)
	if rawtype(a) == "number" then return vec(a * b.x, a * b.y, a * b.z) end
	if rawtype(b) == "number" then return vec(a.x * b, a.y * b, a.z * b) end
	return vec(a.x * b.x, a.y * b.y, a.z * b.z)
end
V.__div = function(a, b) if rawtype(b) == "number" then return vec(a.x / b, a.y / b, a.z / b) end return vec(a.x / b.x, a.y / b.y, a.z / b.z) end
V.__unm = function(a) return vec(-a.x, -a.y, -a.z) end
V.__eq = function(a, b) return a.x == b.x and a.y == b.y and a.z == b.z end
V.__tostring = function(a) return string.format("%f %f %f", a.x, a.y, a.z) end
function V:Dot(b) return self.x * b.x + self.y * b.y + self.z * b.z end V.DotProduct = V.Dot
function V:Cross(b) return vec(self.y * b.z - self.z * b.y, self.z * b.x - self.x * b.z, self.x * b.y - self.y * b.x) end
function V:Length() return sqrt(self.x ^ 2 + self.y ^ 2 + self.z ^ 2) end
function V:LengthSqr() return self.x ^ 2 + self.y ^ 2 + self.z ^ 2 end
function V:Length2D() return sqrt(self.x ^ 2 + self.y ^ 2) end
function V:Length2DSqr() return self.x ^ 2 + self.y ^ 2 end
function V:Distance(b) return (self - b):Length() end
function V:DistToSqr(b) return (self - b):LengthSqr() end
function V:Distance2D(b) return (self - b):Length2D() end
function V:Normalize() local l = self:Length() if l > 0 then self.x, self.y, self.z = self.x / l, self.y / l, self.z / l end return l end
function V:GetNormalized() local v = vec(self.x, self.y, self.z) v:Normalize() return v end V.GetNormal = V.GetNormalized
function V:Set(b) self.x, self.y, self.z = b.x, b.y, b.z end
function V:SetUnpacked(x, y, z) self.x, self.y, self.z = x, y, z end
function V:Unpack() return self.x, self.y, self.z end
function V:Zero() self.x, self.y, self.z = 0, 0, 0 end
function V:Add(b) self.x, self.y, self.z = self.x + b.x, self.y + b.y, self.z + b.z end
function V:Sub(b) self.x, self.y, self.z = self.x - b.x, self.y - b.y, self.z - b.z end
function V:Mul(n) if rawtype(n) == "table" then self.x, self.y, self.z = self.x * n.x, self.y * n.y, self.z * n.z else self.x, self.y, self.z = self.x * n, self.y * n, self.z * n end end
function V:Div(n) self:Mul(1 / n) end
function V:Negate() self.x, self.y, self.z = -self.x, -self.y, -self.z end
function V:IsZero() return self.x == 0 and self.y == 0 and self.z == 0 end
function V:IsEqualTol(b, t) return math.abs(self.x - b.x) <= t and math.abs(self.y - b.y) <= t and math.abs(self.z - b.z) <= t end
function V:WithinAABox(a, b) return self.x >= a.x and self.y >= a.y and self.z >= a.z and self.x <= b.x and self.y <= b.y and self.z <= b.z end
function V:ToTable() return {self.x, self.y, self.z} end
function V:Random(a, b) for _, k in ipairs{"x", "y", "z"} do self[k] = math.Rand(a or -1, b or 1) end end

A.__index = function(t, k)
	local m = A[k] if m ~= nil then return m end
	if k == 1 or k == "pitch" or k == "x" then return rawget(t, "p") elseif k == 2 or k == "yaw" then return rawget(t, "y") elseif k == 3 or k == "roll" or k == "z" then return rawget(t, "r") end
end
local AKey = {[1] = "p", [2] = "y", [3] = "r", pitch = "p", yaw = "y", roll = "r", x = "p", z = "r"}
A.__newindex = function(t, k, v) rawset(t, AKey[k] or k, tonumber(v) or 0) end
local function ang(p, y, r) return setmt({p = p, y = y, r = r}, A) end
function Angle(p, y, r)
	if rawtype(p) == "table" then return ang(p.p, p.y, p.r) end
	if rawtype(p) == "string" and y == nil then local a, b, c = p:match("([-%d%.e]+)%s+([-%d%.e]+)%s+([-%d%.e]+)") return ang(tonumber(a) or 0, tonumber(b) or 0, tonumber(c) or 0) end
	return ang(tonumber(p) or 0, tonumber(y) or 0, tonumber(r) or 0)
end
A.__add = function(a, b) return ang(a.p + b.p, a.y + b.y, a.r + b.r) end
A.__sub = function(a, b) return ang(a.p - b.p, a.y - b.y, a.r - b.r) end
A.__mul = function(a, b) if rawtype(a) == "number" then a, b = b, a end return ang(a.p * b, a.y * b, a.r * b) end
A.__div = function(a, b) return ang(a.p / b, a.y / b, a.r / b) end
A.__unm = function(a) return ang(-a.p, -a.y, -a.r) end
A.__eq = function(a, b) return a.p == b.p and a.y == b.y and a.r == b.r end
A.__tostring = function(a) return string.format("%.3f %.3f %.3f", a.p, a.y, a.r) end
function A:Set(b) self.p, self.y, self.r = b.p, b.y, b.r end
function A:SetUnpacked(p, y, r) self.p, self.y, self.r = p, y, r end
function A:Unpack() return self.p, self.y, self.r end
function A:Zero() self.p, self.y, self.r = 0, 0, 0 end
function A:IsZero() return self.p == 0 and self.y == 0 and self.r == 0 end
function A:ToTable() return {self.p, self.y, self.r} end
function A:Add(b) self.p, self.y, self.r = self.p + b.p, self.y + b.y, self.r + b.r end
function A:Sub(b) self.p, self.y, self.r = self.p - b.p, self.y - b.y, self.r - b.r end
function A:Mul(n) self.p, self.y, self.r = self.p * n, self.y * n, self.r * n end
function A:Div(n) self:Mul(1 / n) end
local function na(a) a = a % 360 if a > 180 then a = a - 360 end return a end
function A:Normalize() self.p, self.y, self.r = na(self.p), na(self.y), na(self.r) end

-- Rotation part of a matrix as 9 numbers: columns are forward, left, up
local function basis(a)
	local p, y, r = rad(a.p), rad(a.y), rad(a.r)
	local sp, cp, sy, cy, sr, cr = sin(p), cos(p), sin(y), cos(y), sin(r), cos(r)
	return cp * cy, sr * sp * cy - cr * sy, cr * sp * cy + sr * sy,
		cp * sy, sr * sp * sy + cr * cy, cr * sp * sy - sr * cy,
		-sp, sr * cp, cr * cp
end
local function unbasis(a, b, c, d, e, f, g, h, i)
	local xy = sqrt(a * a + d * d)
	if xy > 0.001 then return ang(deg(atan2(-g, xy)), deg(atan2(d, a)), deg(atan2(h, i))) end
	return ang(deg(atan2(-g, xy)), deg(atan2(-b, e)), 0)
end
function A:Forward() local a, _, _, d, _, _, g = basis(self) return vec(a, d, g) end
function A:Right() local _, b, _, _, e, _, _, h = basis(self) return vec(-b, -e, -h) end
function A:Up() local _, _, c, _, _, f, _, _, i = basis(self) return vec(c, f, i) end
function V:Angle()
	local x, y, z = self.x, self.y, self.z
	if x == 0 and y == 0 then return ang(z > 0 and 270 or 90, 0, 0) end
	return ang(deg(atan2(-z, sqrt(x * x + y * y))) % 360, deg(atan2(y, x)) % 360, 0)
end
function V:AngleEx(up)
	local f = self:GetNormalized()
	local l = up:Cross(f) if l:Length() < 1e-6 then return self:Angle() end
	l:Normalize() local u = f:Cross(l)
	return unbasis(f.x, l.x, u.x, f.y, l.y, u.y, f.z, l.z, u.z)
end

-- 4x4, row major
M.__index = M
local function mat(t) return setmt(t, M) end
function Matrix(t)
	if rawtype(t) == "table" then
		if t[1] and rawtype(t[1]) == "table" then local r = {} for i = 1, 4 do for j = 1, 4 do r[(i - 1) * 4 + j] = t[i][j] end end return mat(r) end
		local r = {} for i = 1, 16 do r[i] = t[i] end return mat(r)
	end
	return mat{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1}
end
function MatrixFrom(p, an) local a, b, c, d, e, f, g, h, i = basis(an) return mat{a, b, c, p.x, d, e, f, p.y, g, h, i, p.z, 0, 0, 0, 1} end
M.__mul = function(a, b)
	if getmt(b) == V then return vec(a[1] * b.x + a[2] * b.y + a[3] * b.z + a[4], a[5] * b.x + a[6] * b.y + a[7] * b.z + a[8], a[9] * b.x + a[10] * b.y + a[11] * b.z + a[12]) end
	local r = {}
	for i = 0, 12, 4 do local w, x, y, z = a[i + 1], a[i + 2], a[i + 3], a[i + 4] for j = 1, 4 do r[i + j] = w * b[j] + x * b[j + 4] + y * b[j + 8] + z * b[j + 12] end end
	return mat(r)
end
M.__eq = function(a, b) for i = 1, 16 do if a[i] ~= b[i] then return false end end return true end
M.__tostring = function(a) return "VMatrix" end
function M:Set(b) for i = 1, 16 do self[i] = b[i] end end
function M:Identity() self:Set(Matrix()) end M.Reset = M.Identity
function M:IsIdentity() return self == Matrix() end
function M:Zero() for i = 1, 16 do self[i] = 0 end end
function M:GetTranslation() return vec(self[4], self[8], self[12]) end
function M:SetTranslation(v) self[4], self[8], self[12] = v.x, v.y, v.z end
function M:GetScale() return vec(sqrt(self[1] ^ 2 + self[5] ^ 2 + self[9] ^ 2), sqrt(self[2] ^ 2 + self[6] ^ 2 + self[10] ^ 2), sqrt(self[3] ^ 2 + self[7] ^ 2 + self[11] ^ 2)) end
function M:SetScale(v) local s = self:GetScale() for c, k in ipairs{"x", "y", "z"} do local f = s[k] == 0 and 0 or v[k] / s[k] for r = 0, 8, 4 do self[r + c] = self[r + c] * f end end end
function M:GetAngles() local s = self:GetScale() return unbasis(self[1] / s.x, self[2] / s.y, self[3] / s.z, self[5] / s.x, self[6] / s.y, self[7] / s.z, self[9] / s.x, self[10] / s.y, self[11] / s.z) end
function M:SetAngles(an) local s = self:GetScale() local a, b, c, d, e, f, g, h, i = basis(an) self[1], self[2], self[3], self[5], self[6], self[7], self[9], self[10], self[11] = a * s.x, b * s.y, c * s.z, d * s.x, e * s.y, f * s.z, g * s.x, h * s.y, i * s.z end
function M:Translate(v) self:Set(self * mat{1, 0, 0, v.x, 0, 1, 0, v.y, 0, 0, 1, v.z, 0, 0, 0, 1}) end
function M:Rotate(a) self:Set(self * MatrixFrom(vec(0, 0, 0), a)) end
function M:Scale(v) self:Set(self * mat{v.x, 0, 0, 0, 0, v.y, 0, 0, 0, 0, v.z, 0, 0, 0, 0, 1}) end
function M:ScaleTranslation(s) self[4], self[8], self[12] = self[4] * s, self[8] * s, self[12] * s end
function M:GetField(r, c) return self[(r - 1) * 4 + c] end
function M:SetField(r, c, v) self[(r - 1) * 4 + c] = v end
function M:GetForward() return vec(self[1], self[5], self[9]) end
function M:GetRight() return vec(-self[2], -self[6], -self[10]) end
function M:GetUp() return vec(self[3], self[7], self[11]) end
function M:Unpack() return unpack(self, 1, 16) end
function M:SetUnpacked(...) for i = 1, 16 do self[i] = (select(i, ...)) end end
function M:ToTable() return {{unpack(self, 1, 4)}, {unpack(self, 5, 8)}, {unpack(self, 9, 12)}, {unpack(self, 13, 16)}} end
function M:IsRotationMatrix() local s = self:GetScale() for _, k in ipairs{'x', 'y', 'z'} do if math.abs(s[k] - 1) > 0.01 then return false end end local f, r, u = self:GetForward(), self:GetRight(), self:GetUp() return math.abs(f:Dot(r)) < 0.01 and math.abs(f:Dot(u)) < 0.01 and math.abs(r:Dot(u)) < 0.01 end
function M:GetInverseTR()
	local m, t = self, self:GetTranslation()
	local r = mat{m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, m[3], m[7], m[11], 0, 0, 0, 0, 1}
	local p = r * t r[4], r[8], r[12] = -p.x, -p.y, -p.z
	return r
end
function M:GetInverse()
	local a, inv = {}, {}
	for i = 1, 4 do a[i], inv[i] = {}, {} for j = 1, 4 do a[i][j], inv[i][j] = self[(i - 1) * 4 + j], i == j and 1 or 0 end end
	for c = 1, 4 do
		local p = c for r = c, 4 do if math.abs(a[r][c]) > math.abs(a[p][c]) then p = r end end
		if a[p][c] == 0 then return nil end
		a[c], a[p], inv[c], inv[p] = a[p], a[c], inv[p], inv[c]
		local d = a[c][c] for j = 1, 4 do a[c][j], inv[c][j] = a[c][j] / d, inv[c][j] / d end
		for r = 1, 4 do if r ~= c then local f = a[r][c] for j = 1, 4 do a[r][j], inv[r][j] = a[r][j] - f * a[c][j], inv[r][j] - f * inv[c][j] end end end
	end
	return Matrix(inv)
end
function M:Invert() local i = self:GetInverse() if i then self:Set(i) end return i ~= nil end
function M:InvertTR() self:Set(self:GetInverseTR()) end

function A:RotateAroundAxis(axis, d)
	local x, y, z = axis:Unpack() local s, c = sin(rad(d)), cos(rad(d)) local t = 1 - c
	local r = mat{t * x * x + c, t * x * y - s * z, t * x * z + s * y, 0, t * x * y + s * z, t * y * y + c, t * y * z - s * x, 0, t * x * z - s * y, t * y * z + s * x, t * z * z + c, 0, 0, 0, 0, 1}
	self:Set((r * MatrixFrom(vec(0, 0, 0), self)):GetAngles())
end
function V:Rotate(a) self:Set(MatrixFrom(vec(0, 0, 0), a) * self) end
function LocalToWorld(lp, la, wp, wa) local m = MatrixFrom(wp, wa) * MatrixFrom(lp, la) return m:GetTranslation(), m:GetAngles() end
function WorldToLocal(p, a, op, oa) local m = MatrixFrom(op, oa):GetInverseTR() * MatrixFrom(p, a) return m:GetTranslation(), m:GetAngles() end
function LerpVector(t, a, b) return vec(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t) end
function LerpAngle(t, a, b) return ang(a.p + na(b.p - a.p) * t, a.y + na(b.y - a.y) * t, a.r + na(b.r - a.r) * t) end
function OrderVectors(a, b) for _, k in ipairs{"x", "y", "z"} do if a[k] > b[k] then a[k], b[k] = b[k], a[k] end end end

-- LuaJIT differences
local fmt = string.format
function string.format(f, ...)
	local n = select("#", ...)
	if n == 0 then return fmt(f) end
	local a, i = {...}, 0
	for flags, spec in f:gsub("%%%%", ""):gmatch("%%([%-%+ #0-9%.]*)(%a)") do
		i = i + 1
		if spec == "s" and rawtype(a[i]) ~= "string" then a[i] = tostring(a[i]) end
	end
	return fmt(f, unpack(a, 1, n))
end
local ins = table.insert
function table.insert(t, a, ...) if select('#', ...) == 0 then local n = #t + 1 t[n] = a return n end ins(t, a, ...) return a end
local xp = xpcall
function xpcall(f, h, ...) if select("#", ...) == 0 then return xp(f, h) end local a, n = {...}, select("#", ...) return xp(function() return f(unpack(a, 1, n)) end, h) end
function CompileString(s, n, he) local f, e = loadstring(__translate(s), "@" .. (n or "CompileString")) if not f then if he == false then return e end ErrorNoHalt(e) end return f end
RunString = function(s, n) local f = CompileString(s, n) if f then f() end end RunStringEx = RunString
math.Rand = function(a, b) return a + math.random() * (b - a) end
math.tau = math.pi * 2
string.gfind = nil
util, game, engine, system, ents, player, file, language, input, gui, vgui, surface, render, cam, mesh, sql, net, steamworks, physenv, resource, gameevent, debugoverlay, sound, effects, timer, menu, serverlist, achievements, frame_blend, navmesh, gmod, umsg, permissions, video, spawnmenu, derma, infomap, team, cookie = {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}
