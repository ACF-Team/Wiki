-- Scripted entities, weapons and tools, then autorun, like the game does on join
local function loadEnts(dir, global, reg)
	local files, dirs = file.Find(dir .. "/*", "LUA")
	local function one(name, path, folder) _G[global] = {Folder = dir .. "/" .. name, Primary = {}, Secondary = {}} if include(path) ~= nil then end local t = _G[global] _G[global] = nil if t and t.Folder then ProtectedCall(reg, t, name) end end
	for _, f in ipairs(files) do one(f:gsub("%.lua$", ""), dir .. "/" .. f) end
	for _, d in ipairs(dirs) do local p = dir .. "/" .. d .. "/cl_init.lua" if not __exists(p) then p = dir .. "/" .. d .. "/shared.lua" end if __exists(p) and d ~= "gmod_wire_expression2" then one(d, p) end end
end
function LoadAddons()
	hook.Run("PreGamemodeLoaded")
	for _, f in ipairs((file.Find("autorun/*.lua", "LUA"))) do include("autorun/" .. f) end
	for _, f in ipairs((file.Find("autorun/client/*.lua", "LUA"))) do include("autorun/client/" .. f) end
	for _, f in ipairs((file.Find("vgui/*.lua", "LUA"))) do if not Included["vgui/" .. f:lower()] then include("vgui/" .. f) end end
	include("@game/gamemodes/sandbox/gamemode/player_extension.lua")
	loadEnts("weapons", "SWEP", weapons.Register)
	loadEnts("entities", "ENT", scripted_ents.Register)
	hook.Run("OnGamemodeLoaded") hook.Run("PostGamemodeLoaded") hook.Run("Initialize") hook.Run("InitPostEntity")
end
