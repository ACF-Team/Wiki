-- Files, convars, time, timers, entities, materials, rendering state
local setmt, rawtype = setmetatable, type
local function stub(lib, names, ret) for n in names:gmatch("%S+") do lib[n] = lib[n] or function() return ret end end end

-- Loading
local Running = {} Included = {}
ROOTS = {""}
function include(name)
	local dir = Running[#Running] and Running[#Running]:match("^(.*/)") or ""
	local p = __exists(dir .. name) and dir .. name or name
	if not __exists(p) then return ErrorNoHalt("Couldn't include file '" .. name .. "' (from " .. tostring(Running[#Running]) .. ")\n") end
	local src = __read(p)
	local f, e = loadstring(src, "@" .. p)
	if not f then return ErrorNoHalt(e .. "\n") end
	Running[#Running + 1] = p Included[p:lower()] = true
	local r = {xpcall(f, debug.traceback)}
	Running[#Running] = nil
	if not r[1] then return LuaError(r[2]) end
	return unpack(r, 2)
end
local Loaded = {}
local realRequire = require
function require(n)
	if Loaded[n] then return end Loaded[n] = true
	local p = "includes/modules/" .. n .. ".lua"
	if __exists(p) then include(p) else Missing("module:" .. n) end
	return _G[n]
end
AddCSLuaFile = function() end

ERRORS, ERRORCOUNT = {}, 0
function LuaError(e) e = tostring(e) ERRORCOUNT = ERRORCOUNT + 1 local k = e:match("^[^\n]*") if not ERRORS[k] then ERRORS[k] = {n = 0, tb = e, order = ERRORCOUNT} end ERRORS[k].n = ERRORS[k].n + 1 end
function ErrorNoHalt(...) local s = "" for i = 1, select("#", ...) do s = s .. tostring((select(i, ...))) end LuaError("[nohalt] " .. s) end
ErrorNoHaltWithStack = function(...) LuaError(debug.traceback("[nohalt] " .. tostring((...)), 2)) end
function Error(...) local s = "" for i = 1, select("#", ...) do s = s .. tostring((select(i, ...))) end error(s, 2) end
function ProtectedCall(f, ...) local r = {xpcall(f, debug.traceback, ...)} if not r[1] then LuaError(r[2]) return false end return unpack(r) end
LOG = {}
local function out(...) local t = {} for i = 1, select("#", ...) do t[i] = tostring((select(i, ...))) end LOG[#LOG + 1] = table.concat(t, "\t") end
print, Msg, MsgN, MsgAll = out, out, out, out
function MsgC(...) local t = {} for i = 1, select("#", ...) do local v = select(i, ...) if not (getmetatable(v) and getmetatable(v).r == nil and rawtype(v) == "table") then t[#t + 1] = tostring(v) end end LOG[#LOG + 1] = table.concat(t) end
debug.Trace = function() out(debug.traceback()) end

-- Time
local Now = 1
function CurTime() return Now end UnPredictedCurTime, RealTime, SysTime = CurTime, CurTime, CurTime
local DT = 1 / 60
function FrameTime() return DT end RealFrameTime = FrameTime
local Frame = 1 function FrameNumber() return Frame end
engine.TickInterval = function() return 0.015 end engine.TickCount = function() return math.floor(Now / 0.015) end
engine.ActiveGamemode = function() return "sandbox" end engine.GetGames = function() return {} end engine.GetAddons = function() return {} end
engine.GetGamemodes = function() return {} end engine.IsRecordingDemo = function() return false end engine.IsPlayingDemo = engine.IsRecordingDemo
local Timers = {}
function timer.Create(n, d, r, f) Timers[n] = {at = Now + d, d = d, r = r, f = f} end
function timer.Simple(d, f) Timers[{}] = {at = Now + d, d = d, r = 1, f = f} end
function timer.Remove(n) Timers[n] = nil end timer.Destroy = timer.Remove
function timer.Exists(n) return Timers[n] ~= nil end
function timer.Adjust(n, d, r, f) local t = Timers[n] if t then t.d, t.at = d, Now + d t.r, t.f = r or t.r, f or t.f end return t ~= nil end
function timer.Start(n) local t = Timers[n] if t then t.at = Now + t.d t.stop = nil end end
function timer.Stop(n) local t = Timers[n] if t then t.stop = true end end timer.Pause = timer.Stop timer.UnPause = timer.Start
function timer.TimeLeft(n) local t = Timers[n] return t and t.at - Now end
function timer.RepsLeft(n) return Timers[n] and Timers[n].r or 0 end

-- Files
local function find(p, path) local f, d = __find(p), {} local files, dirs = {}, {} for kind, n in f:gmatch("(%a):([^\n]+)") do local t = kind == "f" and files or dirs t[#t + 1] = n end return files, dirs end
function file.Find(p, path) return find((path == "LUA" or path == "lsv" or path == "lcl") and p or "@game/" .. p) end
local Data = {}
local function gp(p, path) return (path == "LUA" or path == "lcl") and p or "@game/" .. p end
function file.Exists(p, path) if path == "DATA" then return Data[p] ~= nil end return __exists(gp(p, path)) end
function file.IsDir(p, path) return __isdir(gp(p, path)) end
function file.CreateDir() end function file.Delete(p) Data[p] = nil end
function file.Size(p, path) return 0 end function file.Time() return 0 end
local F = NewType("File")
function file.Open(p, mode, path)
	local s if path == "DATA" then s = Data[p] else if __exists(gp(p, path)) then s = __raw(gp(p, path)) end end
	if mode:find("r") and not s then return end
	return setmt({p = p, s = mode:find("w") and "" or s or "", pos = 0, w = not mode:find("r")}, F)
end
function F:Read(n) n = n or #self.s local r = self.s:sub(self.pos + 1, self.pos + n) self.pos = self.pos + #r return r end
function F:Write(s) self.s = self.s .. s end function F:Close() if self.w then Data[self.p] = self.s end end
function F:Size() return #self.s end function F:Flush() end function F:Tell() return self.pos end function F:Seek(n) self.pos = n end function F:EndOfFile() return self.pos >= #self.s end
function F:ReadLine() local a, b = self.s:find("[^\n]*\n?", self.pos + 1) local r = self.s:sub(a, b) self.pos = b if r ~= "" then return r end end

-- ConVars and commands
local CV, C = {}, NewType("ConVar")
function CreateConVar(n, d, flags, help, min, max) local k = n:lower() if not CV[k] then CV[k] = setmt({n = n, d = tostring(d), v = tostring(d), h = help or "", min = min, max = max}, C) end return CV[k] end
function GetConVar_Internal(n) return CV[n:lower()] end
function ConVarExists(n) return CV[n:lower()] ~= nil end
function C:GetString() return self.v end function C:GetFloat() return tonumber(self.v) or 0 end function C:GetInt() return math.floor(tonumber(self.v) or 0) end
function C:GetBool() return (tonumber(self.v) or 0) ~= 0 end function C:GetDefault() return self.d end function C:GetName() return self.n end function C:GetHelpText() return self.h end
function C:GetMin() return self.min end function C:GetMax() return self.max end function C:IsFlagSet() return false end function C:GetFlags() return 0 end
local function setcv(c, v) v = tostring(v) if c.v == v then return end local o = c.v c.v = v if cvars and cvars.OnConVarChanged then cvars.OnConVarChanged(c.n, o, v) end end
function C:SetString(v) setcv(self, v) end function C:SetFloat(v) setcv(self, v) end function C:SetInt(v) setcv(self, math.floor(v)) end function C:SetBool(v) setcv(self, v and "1" or "0") end
function C:Revert() setcv(self, self.d) end
function AddConsoleCommand() end
function RunConsoleCommand(n, ...) local c = CV[n:lower()] if c then if select("#", ...) > 0 then setcv(c, (...)) end return end if concommand then concommand.Run(LocalPlayer(), n, {...}, table.concat({...}, " ")) end end
for n, v in pairs{gmod_language = "en", mat_hdr_level = "2", sbox_godmode = "0", physgun_wheelspeed = "10", cl_drawhud = "1", gmod_toolmode = "weld", developer = "0", sv_cheats = "0", gmod_maxammo = "0", gmod_drawhelp = "1", sv_gravity = "600", mat_dxlevel = "95", volume = "1", fps_max = "300", sensitivity = "3", fov_desired = "90", cl_downloadfilter = "all", sv_allowcslua = "0", vgui_visualizelayout = "0", r_shadows = "1", mat_specular = "1", mat_bumpmap = "1", hud_fastswitch = "0", mat_motion_blur_enabled = "0", sv_maxvelocity = "4000", physgun_limited = "0", sbox_maxprops = "200", sbox_playershurtplayers = "1", cl_playermodel = "", cl_playercolor = "0 0 0", cl_weaponcolor = "0 0 0"} do CreateConVar(n, v) end

-- Localization
local L = {}
function language.Add(k, v) L[k:gsub("^#", ""):lower()] = v end
function language.GetPhrase(k) k = tostring(k) local s = k:gsub("^#", "") return L[s:lower()] or k:gsub("^#", "") end
for k, v in __phrases():gmatch("([^\1]+)\1([^\2]*)\2") do L[k:lower()] = v end
function LocalizeText(t) if t:sub(1, 1) == "#" then return L[t:sub(2):lower()] or t end return t end

-- Textures and materials
local T, I = NewType("ITexture"), NewType("IMaterial")
local Tex, Mats = {}, {}
function GetTex(n, w, h, flags)
	n = n:lower():gsub("\\", "/") local t = Tex[n] if __touch then __touch(n) end
	if not t and not w and n:find("^_rt_") then w, h = ScrW(), ScrH() end
	if not t then
		if w then t = setmt({n = n, id = __texrt(n, w, h), w = w, h = h}, T)
		else local tw, th = __texsize(n) t = setmt({n = n, w = tw or 32, h = th or 32, err = not tw, flags = flags or 0}, T) end
		Tex[n] = t
	end
	return t
end
local function texId(t) if not t.id then t.id = __texload(t.n, t.flags or 0) end return t.id end
function T:GetName() return self.n end function T:Width() return self.w end function T:Height() return self.h end T.GetMappingWidth, T.GetMappingHeight = T.Width, T.Height
function T:IsError() return self.err or false end T.IsErrorTexture = T.IsError function T:Download() end function T:GetNumAnimationFrames() return 1 end function T:GetColor(x, y) return Color(__pixel(texId(self), x, y)) end
local function send(id, k, v)
	if v == nil then m_del(id, k) elseif getmetatable(v) == T then m_tex(id, k, texId(v)) elseif isvector(v) then m_vec(id, k, v.x, v.y, v.z) elseif type(v) == "number" then m_num(id, k, v) elseif type(v) == "string" then m_str(id, k, v) end
end
local function setkv(m, k, v) k = k:lower() m.kv[k] = v if m.id then send(m.id, k, v) end end
-- The renderer's own material, made the first time it's drawn
function MatId(m)
	if not m then return 0 end
	if not m.id then if m.file then m.id = m_named(m.n) for k, v in pairs(m.changed or {}) do send(m.id, k, m.kv[k]) end else m.id = m_new(m.shader) for k, v in pairs(m.kv) do send(m.id, k, v) end end end
	return m.id
end
function ForgetAssets() for _, m in pairs(Mats) do if m.file then m.id = nil end end for _, t in pairs(Tex) do if t.flags then t.id = nil if t.err then local w, h = __texsize(t.n) if w then t.w, t.h, t.err = w, h, nil end end end end end
local function newMat(n, shader, kv) return setmt({n = n, shader = shader, kv = kv}, I) end
function Material(n, flags)
	local key = n:lower():gsub("\\", "/"):gsub("^materials/", "") local m = Mats[key]
	if m and __touch then __vmt(m.n) local t = m.kv["$basetexture"] if getmetatable(t) == T then __touch(t.n) end end
	if not m then
		if key:find("%.%a%a%a$") and not key:find("%.vmt$") then
			local f = type(flags) == "string" and flags or "0000000" local bits = (f:sub(4, 4) == "1" and 1 or 0) + (f:sub(6, 6) == "1" and 2 or 0) + (f:sub(5, 5) == "1" and 4 or 0)
			local t = GetTex(key, nil, nil, bits) m = newMat(key:gsub("%.%a+$", ""), "UnlitGeneric", {["$basetexture"] = t, ["$vertexcolor"] = 1, ["$vertexalpha"] = 1, ["$translucent"] = 1}) m.err = t.err
		else
			key = key:gsub("%.vmt$", "")
			local s = __vmt(key) local kv, shader = {}, "UnlitGeneric"
			if s then shader = s:match("^([^\1]*)\1") for k, v in s:gmatch("\2([^\1]+)\1([^\2]*)") do kv[k] = v end end
			if kv["$basetexture"] then kv["$basetexture"] = GetTex(kv["$basetexture"]) end
			m = newMat(key, shader, kv) m.err, m.file = not s, true
		end
		Mats[key] = m
	end
	return m, 0
end
function CreateMaterial(n, shader, kv) local t = {} for k, v in pairs(kv) do t[k:lower()] = v end if type(t["$basetexture"]) == "string" then t["$basetexture"] = GetTex(t["$basetexture"]) end local m = newMat("!" .. n, shader, t) Mats["!" .. n:lower()] = m return m end
function I:GetName() return self.n end function I:GetShader() return self.shader:sub(1, 1):upper() .. self.shader:sub(2):gsub("lit", "Lit"):gsub("generic", "Generic") end function I:IsError() return self.err or false end
local function change(m, k, v) k = k:lower() m.changed = m.changed or {} m.changed[k] = true setkv(m, k, v) end
function I:GetTexture(k) local t = self.kv[k:lower()] if k:lower() ~= "$basetexture" and type(t) == "string" and t ~= "" then t = GetTex(t) self.kv[k:lower()] = t end return getmetatable(t) == T and t or nil end
function I:SetTexture(k, t) change(self, k, type(t) == "string" and GetTex(t) or t) end
function I:GetString(k) local t = self.kv[k:lower()] if t == nil then return end return getmetatable(t) == T and t.n or tostring(t) end
function I:SetString(k, v) change(self, k, tostring(v)) end
function I:GetFloat(k) local v = self.kv[k:lower()] if v == nil and (k == "$alpha") then return 1 end return tonumber(v) end function I:SetFloat(k, v) change(self, k, tonumber(v)) end
function I:GetInt(k) local n = tonumber(self.kv[k:lower()]) return n and math.floor(n) end function I:SetInt(k, v) change(self, k, tonumber(v)) end
function I:GetVector(k) local v = self.kv[k:lower()] if v == nil then return (k == "$color2" or k == "$color") and Vector(1, 1, 1) or nil end if isvector(v) then return v end return Vector((tostring(v):gsub("[%[%]{}]", " "):gsub("^%s+", ""))) end
I.GetVectorLinear = I.GetVector function I:SetVector(k, v) change(self, k, Vector(v)) end
function I:GetMatrix(k) return self.kv[k:lower()] end function I:SetMatrix(k, v) self.kv[k:lower()] = v end
function I:SetUndefined(k) change(self, k, nil) end function I:Recompute() end function I:GetKeyValues() return self.kv end
function I:SetDynamicImage() end function I:SetShader(s) self.shader = s end
function I:Width() local t = self:GetTexture("$basetexture") return t and t.w or 32 end function I:Height() local t = self:GetTexture("$basetexture") return t and t.h or 32 end
function I:GetColor(x, y) local t = self:GetTexture("$basetexture") return t and t:GetColor(x, y) or Color(255, 255, 255) end

-- Entities
local E = NewType("Entity")
local function mid(e) local i = e.__mid if not i then i = __model(e.__m or "models/error.mdl") e.__mid = i end return i end
E.__index = function(t, k) return E[k] end
E.__eq = nil
E.__tostring = function(e) return "[" .. (e.__c or "?") .. "][" .. e.__i .. "]" end
local Ents, NextEnt = {}, 1
NULL = setmt({__i = 0, __c = "NULL", __null = true}, E)
local P = NewType("Player", E) P.__index = function(t, k) local v = P[k] if v ~= nil then return v end return E[k] end P.__tostring = E.__tostring
local W = NewType("Weapon", E) W.__index = P.__index
local function newEnt(mt, class) local e = setmt({__i = -NextEnt, __c = class, __p = Vector(), __a = Angle(), __col = {255, 255, 255, 255}, __kids = {}, __mat = "", __skin = 0, __bg = {}, __sub = {}}, mt) NextEnt = NextEnt + 1 Ents[e] = true return e end
function ClientsideModel(m, rg) local e = newEnt(E, "class C_BaseFlex") e:SetModel(m) return e end
local Ph = FindMetaTable("PhysObj") Ph.__index = Ph
function Ph:IsValid() return true end function Ph:GetMass() return 100 end function Ph:GetMassCenter() local a, b = self:GetAABB() return (a + b) * 0.5 end
-- A new table every time, ACF edits the one it gets
function Ph:GetMeshConvexes() local r = {} for h = 0, __hullcount(self.id) - 1 do local c = {} for v = 0, __hullsize(self.id, h) - 1 do c[v + 1] = {pos = Vector(__hullvert(self.id, h, v))} end r[h + 1] = c end return r end
function Ph:GetMesh() local r = {} for _, c in ipairs(self:GetMeshConvexes()) do for _, v in ipairs(c) do r[#r + 1] = v end end return r end
function Ph:GetAABB() local a, b = Vector(1e9, 1e9, 1e9), Vector(-1e9, -1e9, -1e9) for _, v in ipairs(self:GetMesh()) do local p = v.pos a.x, a.y, a.z = math.min(a.x, p.x), math.min(a.y, p.y), math.min(a.z, p.z) b.x, b.y, b.z = math.max(b.x, p.x), math.max(b.y, p.y), math.max(b.z, p.z) end return a, b end
function Ph:GetVolume() local n = 0 local m = self:GetMesh() for i = 1, #m, 3 do n = n + m[i].pos:Dot(m[i + 1].pos:Cross(m[i + 2].pos)) end return math.abs(n) / 6 end
for n in ("EnableMotion Wake Sleep SetMass SetMaterial EnableCollisions EnableGravity EnableDrag SetPos SetAngles SetVelocity"):gmatch("%S+") do Ph[n] = function() end end
ents.CreateClientProp = function(m) local e = ClientsideModel(m or "models/error.mdl") function e:GetPhysicsObject() if __hullcount(mid(self)) == 0 then return NULL end return setmt({id = mid(self)}, Ph) end return e end ents.CreateClientside = function(c) return newEnt(E, c) end ClientsideScene = ClientsideModel
ents.GetAll = function() return {} end ents.FindByClass, ents.FindInSphere, ents.FindInBox, ents.FindByModel, ents.FindAlongRay, ents.FindInCone, ents.FindInPVS = ents.GetAll, ents.GetAll, ents.GetAll, ents.GetAll, ents.GetAll, ents.GetAll, ents.GetAll
ents.GetByIndex = function() return NULL end Entity = ents.GetByIndex ents.GetCount = function() return 0 end
player.GetAll = function() return {LocalPlayer()} end player.GetHumans = player.GetAll player.GetCount = function() return 1 end player.GetBots = function() return {} end Player = function() return NULL end
function E:IsValid() return not self.__null and not self.__dead end function E:IsWorld() return false end
function E:Remove() self.__dead = true Ents[self] = nil if self.__par then self.__par.__kids[self] = nil end for k in pairs(self.__kids) do k.__par = nil end end
function E:GetTable() return self end function E:EntIndex() return self.__i end function E:GetClass() return self.__c end function E:GetCreationID() return -self.__i end
function E:SetModel(m) self.__m, self.__mid = m, nil end function E:GetModel() return self.__m end function E:Spawn() end function E:Activate() end
function E:GetPos() if self.__par then return self.__par:LocalToWorld(self.__p) end return Vector(self.__p) end E.GetAbsOrigin, E.WorldSpaceCenter, E.GetRenderOrigin, E.GetNetworkOrigin = E.GetPos, E.GetPos, E.GetPos, E.GetPos
function E:GetAngles() if self.__par then return self.__par:LocalToWorldAngles(self.__a) end return Angle(self.__a) end E.GetRenderAngles, E.EyeAngles = E.GetAngles, E.GetAngles
function E:SetPos(p) self.__p = self.__par and self.__par:WorldToLocal(p) or Vector(p) end function E:SetAngles(a) self.__a = self.__par and self.__par:WorldToLocalAngles(a) or Angle(a) end
E.SetAbsOrigin, E.SetRenderOrigin, E.SetRenderAngles = E.SetPos, E.SetPos, E.SetAngles
function E:GetLocalPos() return Vector(self.__p) end function E:GetLocalAngles() return Angle(self.__a) end function E:SetLocalPos(p) self.__p = Vector(p) end function E:SetLocalAngles(a) self.__a = Angle(a) end
function E:GetParent() return self.__par and self.__par:IsValid() and self.__par or NULL end
function E:SetParent(p) local wp, wa = self:GetPos(), self:GetAngles() if self.__par then self.__par.__kids[self] = nil end self.__par = p and p:IsValid() and p or nil if self.__par then self.__par.__kids[self] = true end self:SetPos(wp) self:SetAngles(wa) end
function E:GetChildren() local r = {} for k in pairs(self.__kids) do r[#r + 1] = k end return r end
function E:GetWorldTransformMatrix() return MatrixFrom(self:GetPos(), self:GetAngles()) end
function E:LocalToWorld(v) return self:GetWorldTransformMatrix() * v end function E:WorldToLocal(v) return self:GetWorldTransformMatrix():GetInverseTR() * v end
function E:LocalToWorldAngles(a) return (self:GetWorldTransformMatrix() * MatrixFrom(Vector(), a)):GetAngles() end function E:WorldToLocalAngles(a) return (self:GetWorldTransformMatrix():GetInverseTR() * MatrixFrom(Vector(), a)):GetAngles() end
function E:GetForward() return self:GetAngles():Forward() end function E:GetRight() return self:GetAngles():Right() end function E:GetUp() return self:GetAngles():Up() end
function E:GetColor() local c = self.__col return Color(c[1], c[2], c[3], c[4]) end function E:GetColor4Part() return unpack(self.__col) end
function E:SetColor(c, g, b, a) self.__col = type(c) == "table" and {c.r, c.g, c.b, c.a or 255} or {c, g, b, a or 255} end E.SetColor4Part = E.SetColor
function E:SetMaterial(m) self.__mat = m or "" end function E:GetMaterial() return self.__mat end function E:SetSubMaterial(i, m) if i then self.__sub[i] = m else self.__sub = {} end end function E:GetSubMaterial(i) return self.__sub[i] or "" end
function E:GetMaterials() local r = {} for l in __modelmats(mid(self)):gmatch("[^\n]+") do r[#r + 1] = l end return r end function E:SetSkin(s) self.__skin = s end function E:GetSkin() return self.__skin end function E:SkinCount() return (__modelinfo(mid(self))) end
function E:SetBodygroup(i, v) self.__bg[i] = v end function E:GetBodygroup(i) return self.__bg[i] or 0 end function E:SetBodyGroups() end function E:GetNumBodyGroups() return (select(3, __modelinfo(mid(self)))) end function E:GetBodyGroups() return {} end
function E:SetNoDraw(b) self.__nd = b end function E:GetNoDraw() return self.__nd or false end function E:SetRenderMode(m) self.__rm = m end function E:GetRenderMode() return self.__rm or 0 end function E:DrawShadow() end
function E:EnableMatrix(n, m) self.__mtx = Matrix(m) end function E:DisableMatrix() self.__mtx = nil end
function E:SetModelScale(s) self.__ms = s end function E:GetModelScale() return self.__ms or 1 end
local function bounds(e) local a, b, c, d, f, g = __bounds(mid(e)) return Vector(a, b, c), Vector(d, f, g) end
local function rbounds(e) local a, b, c, d, f, g = __renderbounds(mid(e)) return Vector(a, b, c), Vector(d, f, g) end
E.GetModelBounds, E.GetRenderBounds, E.GetModelRenderBounds, E.GetCollisionBounds = bounds, rbounds, rbounds, bounds function E:OBBMins() return (bounds(self)) end function E:OBBMaxs() local _, b = bounds(self) return b end function E:OBBCenter() local a, b = bounds(self) return (a + b) * 0.5 end
function E:SetRenderBounds() end function E:SetRenderBoundsWS() end function E:BoundingRadius() local a, b = bounds(self) return (b - a):Length() / 2 end E.GetModelRadius = E.BoundingRadius
function E:LookupSequence(n) local i = __sequence(mid(self), tostring(n)) return i, __seqdur(mid(self), i) end function E:SequenceDuration(i) return __seqdur(mid(self), i or self.__seq or 0) end
function E:SetSequence(s) if type(s) == "string" then s = self:LookupSequence(s) end self.__seq = s end function E:GetSequence() return self.__seq or 0 end E.ResetSequence = E.SetSequence function E:SetCycle(c) self.__cyc = c end function E:GetCycle() return self.__cyc or 0 end
function E:SetPlaybackRate() end function E:FrameAdvance() end function E:SetAutomaticFrameAdvance() end function E:SetPoseParameter() end function E:GetSequenceList() local r = {} for i = 0, __seqcount(mid(self)) - 1 do r[i] = __seqname(mid(self), i) end return r end function E:SelectWeightedSequence() return 0 end E.ResetSequenceInfo = E.FrameAdvance
function E:GetBoneCount() return (select(2, __modelinfo(mid(self)))) end function E:LookupBone() end function E:GetBoneName() return "" end function E:SetupBones() end function E:InvalidateBoneCache() end function E:GetBonePosition() return self:GetPos(), self:GetAngles() end function E:GetBoneMatrix() return self:GetWorldTransformMatrix() end function E:LookupAttachment() return 0 end function E:GetAttachment() end function E:GetAttachments() return {} end
function E:GetNWBool(k, d) return d or false end function E:GetNWFloat(k, d) return d or 0 end E.GetNWInt, E.GetNW2Int, E.GetNW2Float, E.GetNetworkedInt = E.GetNWFloat, E.GetNWFloat, E.GetNWFloat, E.GetNWFloat E.GetNW2Bool = E.GetNWBool function E:GetNWString(k, d) return d or "" end E.GetNW2String = E.GetNWString function E:GetNWEntity(k, d) return d or NULL end E.GetNW2Entity = E.GetNWEntity
for n in ("SetNWBool SetNWInt SetNWFloat SetNWString SetNWEntity SetNW2Bool SetNW2Int SetNW2Float SetNW2String SetNW2Entity SetNWVarProxy SetNW2VarProxy EmitSound StopSound SetLOD SetOwner AddEffects RemoveEffects CallOnRemove RemoveCallOnRemove SetEyeTarget SetFlexWeight SetMoveType SetSolid NextThink SetNextClientThink DestroyShadow CreateShadow SetKeyValue PhysicsInit PhysicsInitBox PhysicsInitConvex PhysicsInitMultiConvex PhysicsInitSphere PhysicsDestroy PhysicsFromMesh EnableCustomCollisions SetCollisionBounds SetCollisionGroup SetNotSolid RemoveFromMotionList MarkShadowAsDirty PhysWake AddCallback FrameAdvance SetIK"):gmatch("%S+") do E[n] = function() end end
function E:IsPlayer() return false end E.IsNPC, E.IsWeapon, E.IsVehicle, E.IsRagdoll, E.IsNextBot, E.IsScripted, E.IsDormant, E.IsOnFire, E.IsEffectActive = E.IsPlayer, E.IsPlayer, E.IsPlayer, E.IsPlayer, E.IsPlayer, E.IsPlayer, E.IsPlayer, E.IsPlayer, E.IsPlayer
function E:GetOwner() return NULL end function E:GetVelocity() return Vector() end function E:GetPhysicsObject() return NULL end function E:GetMoveType() return 0 end function E:EyePos() return self:GetPos() end function E:GetMoveParent() return self:GetParent() end function E:GetSaveTable() return {} end function E:WaterLevel() return 0 end function E:Health() return 100 end function E:GetCreationTime() return 0 end
function P:IsPlayer() return true end function P:Nick() return "Viewer" end P.Name, P.GetName = P.Nick, P.Nick function P:SteamID() return "STEAM_0:0:0" end function P:SteamID64() return "0" end function P:UserID() return 1 end function P:AccountID() return 0 end function P:IsAdmin() return false end P.IsSuperAdmin, P.KeyDown, P.KeyPressed, P.InVehicle, P.IsBot, P.Crouching, P.IsListenServerHost, P.IsTyping, P.IsFrozen = P.IsAdmin, P.IsAdmin, P.IsAdmin, P.IsAdmin, P.IsAdmin, P.IsAdmin, P.IsAdmin, P.IsAdmin, P.IsAdmin
function P:Alive() return true end function P:GetActiveWeapon() return NULL end function P:GetWeapon() return NULL end function P:GetWeapons() return {} end function P:GetInfo(n) return GetConVarString(n) end function P:GetInfoNum(n, d) return tonumber(GetConVarString(n)) or d end function P:GetEyeTrace() return util.TraceLine() end function P:GetAimVector() return Vector(1, 0, 0) end function P:GetShootPos() return Vector() end function P:Team() return 1 end function P:GetVehicle() return NULL end function P:GetViewEntity() return self end function P:ConCommand(s) local t = {} for w in s:gmatch("%S+") do t[#t + 1] = w:gsub('"', "") end if t[1] then RunConsoleCommand(unpack(t)) end end function P:ChatPrint() end function P:Ping() return 0 end function P:GetUserGroup() return "user" end function P:GetFOV() return 90 end function P:GetObserverMode() return 0 end
local LP function LocalPlayer() if not LP then LP = newEnt(P, "player") LP.__i = 1 end return LP end
function CreateSound(e, s) return setmt({s = s}, FindMetaTable("CSoundPatch")) end
local S = NewType("CSoundPatch") S.__index = S
function S:Play() self:PlayEx(1, 100) end function S:PlayEx(v, p) if self.id then __sndstop(self.id) end self.on = true self.id = __sndplay(self.s, v, p) end function S:Stop() self.on = false if self.id then __sndstop(self.id) self.id = nil end end function S:IsPlaying() return self.on or false end function S:ChangeVolume(v) if self.id then __sndvol(self.id, v) end end function S:ChangePitch() end function S:FadeOut() self:Stop() end function S:SetSoundLevel() end function S:GetVolume() return 1 end function S:GetPitch() return 100 end
function SoundDuration(s) return __snddur(s) end surface.PlaySound = function(s) __sndplay(s, 1, 100) end EmitSound = function() end sound.Play = function() end
local Scripts = {} sound.Add = function(t) Scripts[t.name] = t end sound.GetProperties = function(n) return Scripts[n] end sound.GetTable = function() return {} end sound.AddSoundOverrides = function() end sound.PlayFile = function() end sound.PlayURL = function() end sound.Generate = function() end

-- Cameras and projection
local Cams, W0, H0 = {}, 1920, 1080
function ScrW() return W0 end function ScrH() return H0 end
local function persp(c)
	local w, h, fov = c.w or W0, c.h or H0, c.fov or 75
	local tx = math.tan(math.rad(fov) / 2) local ty = tx / (c.aspect or (w / h))
	return {view = MatrixFrom(c.origin or Vector(), c.angles or Angle()):GetInverseTR(), tx = tx, ty = ty, x = c.x or 0, y = c.y or 0, w = w, h = h, near = c.znear or 3, far = c.zfar or 28377}
end
local function apply(c) if c and c.d3 then local p = c.p local v = p.view g_camera(v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9], v[10], v[11], v[12], p.tx, p.ty, p.x, p.y, p.w, p.h, p.near, p.far) else g_camera2d() end end
function cam.Start(t) local c = t.type == "2D" and {} or {d3 = true, p = persp(t)} Cams[#Cams + 1] = c apply(c) end
function cam.End() Cams[#Cams] = nil apply(Cams[#Cams]) end cam.End3D, cam.End2D, cam.End3D2D = cam.End, cam.End, cam.End
function cam.Start2D() cam.Start{type = "2D"} end function cam.Start3D(o, a, f, x, y, w, h, n, z) cam.Start{type = "3D", origin = o, angles = a, fov = f, x = x, y = y, w = w, h = h, znear = n, zfar = z} end
function cam.StartOrthoView() end cam.EndOrthoView = cam.StartOrthoView
local function cur3D() for i = #Cams, 1, -1 do if Cams[i].d3 then return Cams[i].p end end end
FindMetaTable("Vector").ToScreen = function(self)
	local c = cur3D() if not c then return {x = 0, y = 0, visible = false} end
	local p = c.view * self local d = p.x local v = d > 0 if math.abs(d) < 1e-3 then d = 1e-3 end
	return {x = c.x + (1 - p.y / d / c.tx) * c.w / 2, y = c.y + (1 - p.z / d / c.ty) * c.h / 2, visible = v}
end
function util.AimVector(a, fov, x, y, w, h) local t = math.tan(math.rad(fov) / 2) local v = a:Forward() + a:Right() * (t * (2 * x / w - 1)) - a:Up() * (t * h / w * (2 * y / h - 1)) v:Normalize() return v end gui.ScreenToVector = function(x, y) return Vector(1, 0, 0) end
function util.IntersectRayWithOBB(s, d, o, a, mi, ma)
	local inv = MatrixFrom(o, a):GetInverseTR() local p = inv * s local q = inv * (s + d) - p local t0, t1 = 0, 1
	for _, k in ipairs{"x", "y", "z"} do if math.abs(q[k]) < 1e-9 then if p[k] < mi[k] or p[k] > ma[k] then return end else local u, v = (mi[k] - p[k]) / q[k], (ma[k] - p[k]) / q[k] if u > v then u, v = v, u end t0, t1 = math.max(t0, u), math.min(t1, v) if t0 > t1 then return end end end
	return s + d * t0, Vector(0, 0, 1), t0
end
function util.IntersectRayWithPlane(s, d, p, n) local k = d:Dot(n) if k == 0 then return end local t = (p - s):Dot(n) / k if t < 0 then return end return s + d * t end
EyePos = function() return Vector() end EyeAngles = function() return Angle() end EyeVector = function() return Vector(1, 0, 0) end
local MStack = {} local function usem(m) if m then g_matrix(unpack(m, 1, 12)) else g_matrix() end end function cam.PushModelMatrix(m, mul) if mul and MStack[#MStack] then m = MStack[#MStack] * m end MStack[#MStack + 1] = Matrix(m) usem(MStack[#MStack]) end function cam.PopModelMatrix() MStack[#MStack] = nil usem(MStack[#MStack]) end cam.GetModelMatrix = function() return MStack[#MStack] or Matrix() end
function cam.Start3D2D(p, a, s) cam.PushModelMatrix(MatrixFrom(p, a)) end cam.End3D2D = function() cam.PopModelMatrix() end
cam.IgnoreZ = function(b) g_ignorez(b) end cam.ApplyShake = function() end

-- 3D drawing
local RC, Blend, CurMat = {1, 1, 1}, 1, nil
function render.SetColorModulation(r, g, b) RC = {r, g, b} end function render.GetColorModulation() return unpack(RC) end function render.SetBlend(b) Blend = b end function render.GetBlend() return Blend end
function render.SetMaterial(m) CurMat = m end function render.SetColorMaterial() CurMat = Material("color") end render.SetColorMaterialIgnoreZ = render.SetColorMaterial function render.GetMaterial() return CurMat end
local Override function render.MaterialOverride(m) Override = m end render.ModelMaterialOverride = render.MaterialOverride render.BrushMaterialOverride, render.WorldMaterialOverride, render.MaterialOverrideByIndex = function() end, function() end, function() end
function E:DrawModel()
	local m = self:GetWorldTransformMatrix() if self.__mtx then m = m * self.__mtx end if self.__ms then m:Scale(Vector(1, 1, 1) * self.__ms) end
	local body, base = 0, 1 if next(self.__bg) then for i = 0, self:GetNumBodyGroups() - 1 do local n = __bodycount(mid(self), i) body = body + (self.__bg[i] or 0) * base base = base * math.max(n, 1) end end
	for i, n in pairs(self.__sub) do if n and n ~= "" then g_sub(i, MatId(Material(n))) end end
	local over = Override or self.__mat ~= "" and Material(self.__mat)
	g_drawmodel(mid(self), RC[1], RC[2], RC[3], Blend, over and MatId(over) or 0, self.__skin, self.__seq or 0, self.__cyc or 0, body, unpack(m, 1, 12))
end
function render.Model(t, e) if e then e:DrawModel() end end
local function vert(p, c, u, v) g_vert(p.x, p.y, p.z, u or 0, v or 0, c.r, c.g, c.b, c.a or 255) end
local function line(a, b, c, z) vert(a, c) vert(b, c) g_prims(0, 1, z or false) end
function render.DrawLine(a, b, c, z) line(a, b, c or color_white, z) end
local function beam(a, b, w0, w1, u0, u1, c, d) g_beam(MatId(CurMat), a.x, a.y, a.z, b.x, b.y, b.z, w0, w1, u0, u1, c.r, c.g, c.b, c.a or 255, d.r, d.g, d.b, d.a or 255) end
function render.DrawBeam(a, b, w, u0, u1, c) c = c or color_white beam(a, b, w, w, u0, u1, c, c) end
local function quad(a, b, c, d, col) vert(a, col, 0, 0) vert(b, col, 1, 0) vert(c, col, 1, 1) vert(a, col, 0, 0) vert(c, col, 1, 1) vert(d, col, 0, 1) g_prims(MatId(CurMat), 0, true) end
function render.DrawQuad(a, b, c, d, col) quad(a, b, c, d, col or color_white) end
function render.DrawQuadEasy(p, n, w, h, col, rot) local an = n:Angle() local r, u = an:Right() * w / 2, an:Up() * h / 2 quad(p - r + u, p + r + u, p + r - u, p - r - u, col or color_white) end
function render.DrawSprite(p, w, h, c) local v = cur3D().view local r, u = Vector(-v[5], -v[6], -v[7]) * w / 2, Vector(v[9], v[10], v[11]) * h / 2 quad(p - r + u, p + r + u, p + r - u, p - r - u, c or color_white) end
local function tri(t, a, b, c) t[#t + 1], t[#t + 2], t[#t + 3] = a, b, c end
function render.DrawSphere(p, r, lo, la, c) c = c or color_white local function v(i, j) local th, ph = i / lo * math.pi * 2, j / la * math.pi return p + Vector(math.sin(ph) * math.cos(th), math.sin(ph) * math.sin(th), math.cos(ph)) * r end for i = 0, lo - 1 do for j = 0, la - 1 do local a, b, e, d = v(i, j), v(i + 1, j), v(i + 1, j + 1), v(i, j + 1) vert(a, c) vert(b, c) vert(e, c) vert(a, c) vert(e, c) vert(d, c) end end g_prims(MatId(CurMat), 0, true) end
local function corners(p, a, mi, ma) local m, c = MatrixFrom(p, a), {} for i = 0, 7 do c[i] = m * Vector(i % 2 == 0 and mi.x or ma.x, math.floor(i / 2) % 2 == 0 and mi.y or ma.y, i < 4 and mi.z or ma.z) end return c end
function render.DrawBox(p, a, mi, ma, c) local k = corners(p, a, mi, ma) for _, f in ipairs{{0, 2, 3, 1}, {4, 5, 7, 6}, {0, 1, 5, 4}, {2, 6, 7, 3}, {0, 4, 6, 2}, {1, 3, 7, 5}} do quad(k[f[1]], k[f[2]], k[f[3]], k[f[4]], c or color_white) end end
function render.DrawWireframeBox(p, a, mi, ma, c, z) local k = corners(p, a, mi, ma) for _, e in ipairs{{0, 1}, {1, 3}, {3, 2}, {2, 0}, {4, 5}, {5, 7}, {7, 6}, {6, 4}, {0, 4}, {1, 5}, {2, 6}, {3, 7}} do line(k[e[1]], k[e[2]], c or color_white, z) end end
function render.DrawWireframeSphere(p, r, lo, la, c, z) for j = 1, la - 1 do for i = 0, lo - 1 do local function v(a, b) local th, ph = a / lo * math.pi * 2, b / la * math.pi return p + Vector(math.sin(ph) * math.cos(th), math.sin(ph) * math.sin(th), math.cos(ph)) * r end line(v(i, j), v(i + 1, j), c, z) line(v(i, j), v(i, j + 1), c, z) end end end
local BeamPts, BeamMat function render.StartBeam() BeamPts = {} end function render.AddBeam(p, w, u, c) BeamPts[#BeamPts + 1] = {p, w, u, c} end function render.EndBeam() for i = 1, #BeamPts - 1 do local a, b = BeamPts[i], BeamPts[i + 1] beam(a[1], b[1], a[2], b[2], a[3], b[3], a[4] or color_white, b[4] or color_white) end end
function render.SuppressEngineLighting(b) g_fullbright(b) end
local Light = {} local function sendLight() local t = {} for i = 0, 5 do local c = Light[i] or {1, 1, 1} t[#t + 1], t[#t + 2], t[#t + 3] = c[1], c[2], c[3] end g_light(unpack(t)) end
function render.ResetModelLighting(r, g, b) for i = 0, 5 do Light[i] = {r, g, b} end sendLight() end function render.SetModelLighting(i, r, g, b) Light[i] = {r, g, b} sendLight() end
function render.Clear(r, g, b, a, d, s) g_clear(r, g, b, a or 255, d or false, s or false) end render.ClearDepth = function() g_clear(-1, 0, 0, 0, true, false) end render.ClearStencil = function() g_clear(-1, 0, 0, 0, false, true) end
local function st(n) return function(v) g_stencil(n, v == true and 1 or v or 0) end end
render.SetStencilEnable, render.SetStencilWriteMask, render.SetStencilTestMask, render.SetStencilReferenceValue, render.SetStencilCompareFunction, render.SetStencilPassOperation, render.SetStencilFailOperation, render.SetStencilZFailOperation = st"enable", st"wmask", st"tmask", st"ref", st"func", st"pass", st"fail", st"zfail"
render.OverrideColorWriteEnable = function(a, b) g_nowrite(a and not b) end render.OverrideDepthEnable = function(a, b) g_depthwrite(not a and -1 or b and 1 or 0) end render.OverrideBlend = function() end render.OverrideAlphaWriteEnable = function() end render.OverrideBlendFunc = render.OverrideBlend
local Screen = setmt({n = "_rt_screen", id = -1, w = W0, h = H0}, T) local RT, RTs = Screen, {}
function render.GetRenderTarget() return RT end function render.SetRenderTarget(t) RT = t or Screen g_target(RT.id) end function render.GetScreenEffectTexture(i) return GetTex("_rt_fullframefb" .. (i == 1 and "1" or ""), W0, H0) end function GetRenderTarget(n, w, h) return GetTex(n, w, h) end GetRenderTargetEx = GetRenderTarget
function render.PushRenderTarget(t) RTs[#RTs + 1] = RT render.SetRenderTarget(t) end function render.PopRenderTarget() render.SetRenderTarget(table.remove(RTs)) end
function render.CopyRenderTargetToTexture(t) g_copyrt(t.id) end function render.UpdateScreenEffectTexture(i) g_copyrt(render.GetScreenEffectTexture(i or 0).id) end function render.DrawScreenQuad() g_screenquad(MatId(CurMat)) end render.DrawTextureToScreen = function() end
render.SetScissorRect = function(x, y, r, b, on) g_scissor(x, y, r, b, on or false) end
for i, n in ipairs{"GetBloomTex0", "GetBloomTex1", "GetSmallTex0", "GetSmallTex1", "GetMoBlurTex0", "GetMoBlurTex1", "GetMorphTex0", "GetMorphTex1", "GetSuperFPTex", "GetSuperFPTex2", "GetPowerOfTwoTexture", "GetRefractTexture", "GetResolvedFullFrameDepth", "GetFullScreenDepthTexture"} do render[n] = function() return GetTex("_rt_" .. n, 256, 256) end end
render.EnableClipping = function(b) local o = ClipOn ClipOn = b g_clipenable(b) return o or false end render.PushCustomClipPlane = function(n, d) g_pushclip(n.x, n.y, n.z, d) end render.PopCustomClipPlane = function() g_popclip() end
render.GetViewSetup = function() return {origin = Vector(), angles = Angle(), fov = 90} end render.SupportsHDR = function() return true end render.GetDXLevel = function() return 95 end render.SupportsPixelShaders_2_0 = render.SupportsHDR render.MaxTextureWidth = function() return 4096 end render.MaxTextureHeight = render.MaxTextureWidth render.GetLightColor = function() return Vector(1, 1, 1) end render.ComputeLighting = render.GetLightColor render.ComputeDynamicLighting = render.GetLightColor render.GetAmbientLightColor = render.GetLightColor render.GetHDREnabled = render.SupportsHDR render.GetToneMappingScaleLinear = render.GetLightColor
stub(render, "UpdateRefractTexture SetLightingOrigin SetLightingMode SetAmbientLight SetLocalModelLights PushFilterMag PushFilterMin PopFilterMag PopFilterMin CullMode SetShadowColor SetGoalToneMappingScale SetToneMappingScaleLinear SetViewPort PushFlashlightMode PopFlashlightMode RenderView RenderHUD SetFogZ FogMode FogStart FogEnd FogColor FogMaxDensity SetLightmapTexture Spin SetShadowsDisabled SetWriteDepthToDestAlpha CapturePixels SetStencilStub PerformFullScreenStencilOperation TurnOnToneMapping")
local Ms = NewType("IMesh") Ms.__index = Ms
local White, NoN = {r = 255, g = 255, b = 255, a = 255}, {x = 0, y = 0, z = 0}
function Mesh(m) return setmt({}, Ms) end function Ms:IsValid() return not self.dead end
function Ms:BuildFromTriangles(t) if self.id then g_freemesh(self.id) end self.id = g_newmesh() for _, v in ipairs(t) do local p, n, c = v.pos, v.normal or NoN, v.color or White g_meshvert(self.id, p.x, p.y, p.z, n.x, n.y, n.z, v.u or 0, v.v or 0, c.r, c.g, c.b, c.a or 255) end end
function Ms:Destroy() self.dead = true if self.id then g_freemesh(self.id) self.id = nil end end
function Ms:Draw() if self.id then g_drawmesh(MatId(CurMat), self.id) end end
local Build, BV, Prim, Target function mesh.Begin(a, b, c) if getmetatable(a) == Ms then Target, Prim = a, b else Target, Prim = nil, a end Build, BV = {}, {} end
function mesh.Position(v, y, z) BV.pos = y and Vector(v, y, z) or Vector(v) end function mesh.Normal(v) BV.normal = v end function mesh.TexCoord(s, u, v) if s == 0 then BV.u, BV.v = u, v end end function mesh.Color(r, g, b, a) BV.color = {r = r, g = g, b = b, a = a} end function mesh.AdvanceVertex() Build[#Build + 1] = BV BV = {color = BV.color} end stub(mesh, "TangentS TangentT TangentX UserData Specular")
function mesh.Quad(a, b, c, d, col) for i, p in ipairs{a, b, c, d} do Build[#Build + 1] = {pos = p, u = (i == 2 or i == 3) and 1 or 0, v = i > 2 and 1 or 0, color = col} end end
function mesh.QuadEasy(p, n, w, h, col) local an = n:Angle() local r, u = an:Right() * w / 2, an:Up() * h / 2 mesh.Quad(p - r + u, p + r + u, p + r - u, p - r - u, col) end
mesh.VertexCount = function() return #Build end
function mesh.End() local t = Build if Prim == 7 then t = {} for i = 1, #Build - 3, 4 do local a, b, c, d = Build[i], Build[i + 1], Build[i + 2], Build[i + 3] tri(t, a, b, c) tri(t, a, c, d) end elseif Prim == 1 then for i = 1, #Build - 1, 2 do line(Build[i].pos, Build[i + 1].pos, Build[i].color, true) end return end if Target then Target:BuildFromTriangles(t) return end for _, v in ipairs(t) do vert(v.pos, v.color or White, v.u, v.v) end g_prims(MatId(CurMat), 0, true) end

-- Everything else the addons touch
function util.PrecacheModel() end util.PrecacheSound = util.PrecacheModel util.IsValidModel = function(m) return __hasmodel(m) end util.IsValidProp = util.IsValidModel util.IsModelLoaded = util.IsValidModel
util.GetModelMeshes = function(m) local r = {} for i = 0, __trianglesbegin(__model(m), 0) - 1 do local mat, n = __trianglesmat(i) local t = {} for k = 0, n - 1 do local x, y, z, a, b, c, u, v = __trianglesvert(i, k) t[k + 1] = {pos = Vector(x, y, z), normal = Vector(a, b, c), u = u, v = v} end r[i + 1] = {material = mat, triangles = t, verticies = t} end return r end util.GetModelInfo = function(m) local a, b, c, d, e, f = __bounds(__model(m)) return {HullMin = Vector(a, b, c), HullMax = Vector(d, e, f), KeyValues = "", SkinCount = 1, MeshCount = 1} end util.TraceLine = function() return {Hit = false, HitPos = Vector(), StartPos = Vector(), Entity = NULL, HitNormal = Vector(), Fraction = 1, Normal = Vector(1, 0, 0), MatType = 0} end util.TraceHull, util.TraceEntity = util.TraceLine, util.TraceLine util.GetPixelVisibleHandle = function() return {} end util.PixelVisible = function() return 1 end
util.JSONToTable = function(s) local f = loadstring("return " .. __json2lua(s)) return f and f() end
local function js(v) if isstring(v) then return __jsonstr(v) elseif isnumber(v) or isbool(v) then return tostring(v) elseif istable(v) then local p = {} if #v > 0 then for _, x in ipairs(v) do p[#p + 1] = js(x) end return "[" .. table.concat(p, ",") .. "]" end for k, x in pairs(v) do p[#p + 1] = __jsonstr(tostring(k)) .. ":" .. js(x) end return "{" .. table.concat(p, ",") .. "}" end return __jsonstr(tostring(v)) end util.TableToJSON = js
util.CRC = function(s) local h = 5381 for i = 1, #s do h = (h * 33 + s:byte(i)) % 4294967296 end return tostring(h) end util.SHA256, util.MD5, util.SHA1 = util.CRC, util.CRC, util.CRC util.Compress = function(s) return s end util.Decompress = util.Compress util.Base64Encode = util.Compress util.Base64Decode = util.Compress util.KeyValuesToTable = function() return {} end util.KeyValuesToTablePreserveOrder = util.KeyValuesToTable util.NetworkStringToID = function() return 0 end util.NetworkIDToString = function() end util.AddNetworkString = function() return 0 end util.SharedRandom = function(_, a, b) return (a + b) / 2 end util.DateStamp = function() return "" end util.GetSurfaceIndex = function() return 0 end util.GetSurfaceData = function() end util.GetSurfacePropName = function() return "" end util.PointContents = function() return 0 end util.IsInWorld = function() return true end util.Effect = function() end util.ScreenShake = util.Effect util.DecalMaterial = function() return "" end util.Decal = util.Effect util.SteamIDTo64 = function() return "0" end util.SteamIDFrom64 = function() return "" end util.GetPlayerTrace = function() return {} end util.TypeToString, util.StringToType = tostring, function(s) return s end util.ParticleTracerEx = util.Effect util.TimerCycle = function() return 0 end util.GetModelMeshesRaw = nil
game.SinglePlayer = function() return false end game.MaxPlayers = function() return 1 end game.GetMap = function() return "web" end game.IsDedicated = function() return false end game.GetWorld = function() return NULL end game.GetIPAddress = function() return "loopback" end game.GetTimeScale = function() return 1 end game.GetAmmoID = function() return -1 end game.GetAmmoName = function() end stub(game, "AddParticles AddDecal AddAmmoType BuildAmmoTypes RemoveRagdolls") game.GetAmmoTypes = function() return {} end
system.IsLinux = function() return false end system.IsOSX = system.IsLinux system.IsWindows = function() return true end system.HasFocus = system.IsWindows system.SteamTime = os.time system.AppTime = CurTime system.UpTime = CurTime system.GetCountry = function() return "US" end system.BatteryPower = function() return 255 end system.IsWindowed = system.IsWindows
local NR = {} net.Start = function() return true end net.Receive = function(n, f) NR[n:lower()] = f end net.Receivers = NR net.ReadHeader = function() return 0 end net.BytesWritten = function() return 0 end net.BytesLeft = net.BytesWritten stub(net, "WriteBit WriteData WriteDouble WriteFloat WriteInt WriteNormal WriteString WriteUInt WriteVector WriteAngle WriteMatrix WriteUInt64 WriteInt64 SendToServer Abort WritePlayer")
usermessage = nil SendUserMessage = function() end
sql.Query = function() end sql.QueryRow = sql.Query sql.QueryValue = sql.Query sql.TableExists = function() return true end sql.SQLStr = function(s) return "'" .. tostring(s) .. "'" end sql.LastError = function() return "" end sql.Begin, sql.Commit, sql.m_strError = sql.Query, sql.Query, nil
HTTP = function() return false end GetHostName = function() return "web" end GetGlobalBool = function(_, d) return d or false end GetGlobalInt = function(_, d) return d or 0 end GetGlobalFloat, GetGlobal2Int, GetGlobal2Float = GetGlobalInt, GetGlobalInt, GetGlobalInt GetGlobalString = function(_, d) return d or "" end GetGlobal2Bool = GetGlobalBool GetGlobal2String = GetGlobalString GetGlobalEntity = function() return NULL end GetViewEntity = LocalPlayer IsFirstTimePredicted = function() return true end PrecacheParticleSystem = function() end ParticleEffect = PrecacheParticleSystem ParticleEffectAttach = PrecacheParticleSystem CreateParticleSystem = PrecacheParticleSystem DynamicLight = function() return {} end EffectData = function() return setmt({}, {__index = function() return function() end end}) end ParticleEmitter = function() end DermaMenuStub = nil ProjectedTexture = function() return NULL end HSVToColorStub = nil SetClipboardText = function() end DisableClipping = function(b) local o = CLIPOFF CLIPOFF = b g_noclip(b) return o or false end VGUIFrameTime = CurTime GetRenderTargetStub = nil
physenv.GetGravity = function() return Vector(0, 0, -600) end physenv.GetPerformanceSettings = function() return {MaxVelocity = 4000, MaxAngularVelocity = 3600} end physenv.AddSurfaceData = function() end resource.AddFile = function() end resource.AddWorkshop = resource.AddFile resource.AddSingleFile = resource.AddFile gameevent.Listen = function() end steamworks.RequestPlayerInfo = function() end steamworks.GetPlayerName = function() return "" end stub(steamworks, "FileInfo DownloadUGC Download ViewFile IsSubscribed") effects.Register = nil stub(debugoverlay, "Line Box Sphere Text Cross Axis Triangle SweptBox BoxAngles EntityTextAtPosition Grid ScreenText") achievements.GetCount = function() return 0 end stub(achievements, "SpawnedProp EatBall") gmod.GetGamemode = function() return GAMEMODE end
function NamedColor(n) return Color(255, 255, 255, 255) end -- From the HUD scheme
function ColorToHSV(c) local r, g, b = c.r / 255, c.g / 255, c.b / 255 local mx, mn = math.max(r, g, b), math.min(r, g, b) local d, h = mx - mn, 0 if d > 0 then if mx == r then h = ((g - b) / d) % 6 elseif mx == g then h = (b - r) / d + 2 else h = (r - g) / d + 4 end end return h * 60, mx == 0 and 0 or d / mx, mx end
function ColorToHSL(c) local r, g, b = c.r / 255, c.g / 255, c.b / 255 local mx, mn = math.max(r, g, b), math.min(r, g, b) local d, l = mx - mn, (mx + mn) / 2 return (ColorToHSV(c)), d == 0 and 0 or d / (1 - math.abs(2 * l - 1)), l end
for n, v in pairs{ReadUInt = 0, ReadInt = 0, ReadFloat = 0, ReadDouble = 0, ReadBit = 0, ReadString = "", ReadData = ""} do net[n] = function() return v end end net.ReadVector, net.ReadAngle, net.ReadBool, net.ReadNormal = Vector, Angle, function() return false end, Vector
stub(net, "Broadcast Send SendOmit SendPAS SendPVS")
function util.IntersectRayWithTriangle(o, d, a, b, c) local e1, e2 = b - a, c - a local p = d:Cross(e2) local det = e1:Dot(p) if math.abs(det) < 1e-9 then return end local t = o - a local u = t:Dot(p) / det if u < 0 or u > 1 then return end local q = t:Cross(e1) local v = d:Dot(q) / det if v < 0 or u + v > 1 then return end local k = e2:Dot(q) / det if k >= 0 then return k, u, v end end
bit = {} for n in ("band bor bxor bnot lshift rshift arshift rol ror tobit bswap"):gmatch("%S+") do bit[n] = _G["__bit_" .. n] end bit.tohex = function(n, d) return string.format("%0" .. (d or 8) .. "x", n % 4294967296) end

local function RunTimers() for k, t in pairs(Timers) do if not t.stop and Now >= t.at then if t.r == 1 then Timers[k] = nil else if t.r > 1 then t.r = t.r - 1 end t.at = Now + t.d end ProtectedCall(t.f) end end end
function StepFrame(dt) DT = dt Now = Now + dt Frame = Frame + 1 RunTimers() if hook then ProtectedCall(hook.Run, "Tick") ProtectedCall(hook.Run, "Think") end VGUIThink() Rehover() g_begin() VGUIPaint() g_finish() end

for name, lib in pairs{util = util, game = game, engine = engine, system = system, ents = ents, player = player, file = file, input = input, gui = gui, surface = surface, render = render, cam = cam, mesh = mesh, net = net, sound = sound, timer = timer, steamworks = steamworks, physenv = physenv, sql = sql} do
	setmt(lib, {__index = function(_, k) Missing(name .. "." .. tostring(k)) end})
end
setmt(E, {__index = function(_, k) if type(k) == "string" and k:find("^[A-Z]%l") then Missing("Entity:" .. k) end end})
