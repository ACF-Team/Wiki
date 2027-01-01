-- Ponder's own window, on a page. Its pages wait for their files
local Waiting
local function need(id, f) if __haspack(id) then f() else Waiting = f __needpack(id) end end
function PackReady() local f = Waiting Waiting = nil if f then ProtectedCall(f) end end
local Options = {}
-- What the page asked for, every time a storyboard loads
local function apply(ui, id)
	local main = ui.MainPanel
	if Options.home and id ~= Options.home and #ui.Actions == 0 then
		local home = Options.home
		ui:AddBackAction(string.format(language.GetPhrase("ponder.back_to_addon"), language.GetPhrase(Ponder.API.GetStoryboard(home).MenuName)), function(w) w:LoadStoryboard(home) end)
	end
	ui.Close:SetVisible(Options.back or #ui.Actions > 0) ui.Minimize:SetVisible(Options.back and not Options.menu)
	main.StoryboardIcon:SetVisible(not Options.noui) main.Controls:SetVisible(not Options.nocontrols)
	-- Nothing else could pause it
	if Options.nocontrols then function main:OnMousePressed(key) if key == MOUSE_LEFT then self.Playback:TogglePause() end end end
	if Options.loop then
		local playback = main.Playback local done = playback.OnComplete
		function playback:OnComplete() done(self) timer.Simple(1, function() if IsValid(main) and main.Playback == self and self.Complete then self:Play() end end) end
	end
end
-- Packed has the addons whose storyboards are here, the others would be empty
function HookPonder(packed)
	if packed then for a in pairs(Ponder.API.RegisteredAddons) do if not packed[a] then Ponder.API.RegisteredAddons[a] = nil end end end
	local UI = vgui.GetControlTable("Ponder.UI")
	local function gate(name, pack)
		local real = UI[name]
		UI[name] = function(self, ...) local a = {...} need(pack or a[1], function() if IsValid(self) then real(self, unpack(a)) end end) end
	end
	local load = UI.LoadStoryboard function UI:LoadStoryboard(id) load(self, id) apply(self, id) end
	gate("LoadStoryboard") gate("LoadIndex", "index") gate("LoadAddonIndex", "index") gate("LoadAddonCategoriesIndex", "index")
	-- There's nowhere to go back to from the first page, which is an addon's categories if only one was asked for
	local list = UI.LoadIndex function UI:LoadIndex() list(self) self.Close:SetVisible(false) end
	local index = UI.LoadAddonIndex function UI:LoadAddonIndex(addon) index(self, addon) self.Close:SetVisible(addon ~= Options.addon) end
	local categories = UI.LoadAddonCategoriesIndex function UI:LoadAddonCategoriesIndex(...) categories(self, ...) self.Close:SetVisible(true) end
	-- There's no game behind it to blur and darken
	function UI:Paint() end
	local gone = UI.OnRemove
	function UI:OnRemove() gone(self) if Ponder.UIWindow == self then Ponder.UIWindow = nil __closed() end end
end
function EmbedStoryboard(id, loop, noui, nocontrols, back, addon)
	CloseStoryboard()
	Options = {home = id ~= "index" and not back and id or nil, loop = loop, noui = noui, nocontrols = nocontrols, back = back or id == "index", menu = id == "index", addon = id == "index" and addon or nil}
	if id == "index" then local ui = vgui.Create("Ponder.UI") Ponder.UIWindow = ui ui.Minimize:SetVisible(false) if Options.addon then ui:LoadAddonIndex(Options.addon) else ui:LoadIndex() end return end
	Ponder.Open(id)
	if not back then return end
	local board = Ponder.API.GetStoryboard(id) local addon, category = board.AddonName, board.CategoryName
	local a, c = Ponder.API.RegisteredAddons[addon], Ponder.API.RegisteredAddonCategories[addon][category]
	Ponder.UIWindow:AddBackAction(string.format(language.GetPhrase("ponder.back_to_category"), language.GetPhrase(a.Name), language.GetPhrase(c.Name)), function(ui) ui:LoadAddonCategoriesIndex(addon, category) end)
end
-- For the stills, only the scene
function HideControls() local ui = Ponder.UIWindow local m = ui.MainPanel ui.Close:SetVisible(false) ui.Minimize:SetVisible(false) if IsValid(m.Controls) then m.Controls:SetVisible(false) m.StoryboardIcon:SetVisible(false) end end
function CloseStoryboard() local ui = Ponder.UIWindow Ponder.UIWindow = nil if IsValid(ui) then ui:Remove() StepFrame(0) end end
