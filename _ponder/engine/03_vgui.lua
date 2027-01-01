-- Native Panel: hierarchy, docking, text, painting, input
local rawget, rawset, setmt = rawget, rawset, setmetatable
local P = NewType("Panel")
local N = {} -- key of the native state on a panel
local floor, max, min = math.floor, math.max, math.min
P.__index = function(t, k)
	local v = P[k] if v ~= nil then return v end
	if k == "x" then return rawget(t, N).x elseif k == "y" then return rawget(t, N).y elseif k == "Hovered" then return rawget(t, N) == HoverN end
end
P.__newindex = function(t, k, v) if k == "x" then t:SetPos(v, rawget(t, N).y) elseif k == "y" then t:SetPos(rawget(t, N).x, v) else rawset(t, k, v) end end
P.__tostring = function(p) local n = rawget(p, N) return n.dead and "[NULL Panel]" or "Panel: [name:" .. tostring(n.name) .. "][class:" .. n.class .. "]" end
local All, Order = {}, 0
local World
local function call(p, f, ...) local fn = p[f] if fn then return select(2, ProtectedCall(fn, p, ...)) end end
local function newPanel(class, parent, name)
	Order = Order + 1
	local n = {class = class, name = name, kids = {}, x = 0, y = 0, w = 64, h = class == "ModelImage" and 64 or 24, vis = true, z = 0, ord = Order, dock = 0, ml = 0, mt = 0, mr = 0, mb = 0, pl = 0, pt = 0, pr = 0, pb = 0, dirty = true, mouse = true, kb = class == "EditablePanel" or class == "TextEntry", alpha = 255, text = "", font = "DermaDefault", align = 4, ix = 0, iy = 0, fg = {255, 255, 255, 255}, bg = {0, 0, 0, 0}, pbg = true, enabled = true}
	local p = setmt({[N] = n}, P) n.p = p All[p] = true
	return p, n
end
local Native = {Panel = true, Label = true, EditablePanel = true, TextEntry = true, RichText = true, ModelImage = true, HTML = true, Awesomium = true, Chromium = true, Button = true, CheckButton = true, URLLabel = true, AchievementIcon = true, AvatarImage = true, TGAImage = true, PropertySheet = true, Frame = true, Slider = true, ImagePanel = true, ContextBase = true, Divider = true, ListPanel = true, ProgressBar = true, MenuItem = true}
function vgui.Create(class, parent, name)
	if not Native[class] then Missing("panelclass:" .. tostring(class)) return end
	local p = newPanel(class, parent, name) if parent == nil then parent = World end p:SetParent(parent) return p
end
World = newPanel("Panel", nil, "GModBase") rawget(World, N).w, rawget(World, N).h = ScrW(), ScrH()
function vgui.GetWorldPanel() return World end function GetHUDPanel() return World end
function vgui.GetAll() local r = {} for p in pairs(All) do r[#r + 1] = p end return r end
function vgui.GetHoveredPanel() return HoverN and not HoverN.dead and HoverN.p or nil end
function vgui.GetKeyboardFocus() return FocusN and not FocusN.dead and FocusN.p or nil end
function vgui.FocusedHasParent(p) local f = vgui.GetKeyboardFocus() return f and f:HasParent(p) or false end
function vgui.CursorVisible() return true end function vgui.IsHoveringWorld() return false end

local function G(p) return rawget(p, N) end
local function dirty(n) n.dirty = true end
local function sortKids(n) table.sort(n.kids, function(a, b) if a.z ~= b.z then return a.z < b.z end return a.ord < b.ord end) end
function P:IsValid() return not G(self).dead end function P:GetTable() return self end function P:GetClassName() return G(self).class end function P:GetName() return G(self).name or "" end function P:SetName(s) G(self).name = s end
-- Child hooks count from here, a class can add children in Init before its own are in place
function P:Prepare() local n = G(self) n.ready, n.added, n.removed = true, self.OnChildAdded ~= nil, self.OnChildRemoved ~= nil end
function P:GetParent() local q = G(self).parent return q and q.p or nil end
function P:SetParent(q)
	if q == nil and self ~= World then q = World end local n, m = G(self), q and G(q) if n.parent == m or m == n then return end
	if n.parent then table.RemoveByValueN(n.parent.kids, n) dirty(n.parent) if n.parent.removed then call(n.parent.p, "OnChildRemoved", self) end end
	n.parent = m if m then m.kids[#m.kids + 1] = n sortKids(m) dirty(m) if m.added then call(m.p, "OnChildAdded", self) end end dirty(n)
end
function table.RemoveByValueN(t, v) for i = 1, #t do if t[i] == v then return table.remove(t, i) end end end
function P:GetChildren() local r = {} for i, k in ipairs(G(self).kids) do r[i] = k.p end return r end
function P:GetChild(i) local k = G(self).kids[i + 1] return k and k.p end function P:ChildCount() return #G(self).kids end
function P:HasChildren() return #G(self).kids > 0 end function P:HasParent(q) local n = G(self).parent while n do if n.p == q then return true end n = n.parent end return false end
local Doomed = {}
function P:Remove() local n = G(self) if n.marked then return end n.marked = true Doomed[#Doomed + 1] = n end function P:IsMarkedForDeletion() return G(self).marked or false end
local function kill(n) if n.dead then return end call(n.p, "OnRemove") for i = #n.kids, 1, -1 do kill(n.kids[i]) end n.dead = true All[n.p] = nil if n.parent then table.RemoveByValueN(n.parent.kids, n) dirty(n.parent) end end
function P:GetPos() local n = G(self) return n.x, n.y end
function P:SetPos(x, y) local n = G(self) n.x, n.y = floor((tonumber(x) or 0) + 0), floor((tonumber(y) or 0) + 0) end
function P:GetSize() local n = G(self) return n.w, n.h end function P:GetWide() return G(self).w end function P:GetTall() return G(self).h end function P:GetBounds() local n = G(self) return n.x, n.y, n.w, n.h end
function P:SetSize(w, h) local n = G(self) w, h = max(floor(tonumber(w) or 0), 0), max(floor(tonumber(h) or w or 0), 0) if n.w == w and n.h == h then return end n.w, n.h = w, h if #n.kids > 0 then DockKids(n) end dirty(n) if n.dock ~= 0 and n.parent then dirty(n.parent) end if n.ready or rawget(self, "OnSizeChanged") then call(self, "OnSizeChanged", w, h) end end
function P:SetMinimumSize(w, h) G(self).minw, G(self).minh = w, h end
function P:SetVisible(b) local n = G(self) b = b and true or false if n.vis ~= b then n.vis = b dirty(n) if n.parent then dirty(n.parent) end end end function P:IsVisible() return G(self).vis end
function P:SetZPos(z) local n = G(self) n.z = z if n.parent then sortKids(n.parent) dirty(n.parent) end end function P:GetZPos() return G(self).z end
function P:MoveToFront() local n = G(self) local q = n.parent if not q or q.kids[#q.kids] == n then return end Order = Order + 1 n.ord = Order sortKids(q) end
function P:MoveToBack() local n = G(self) n.ord = -Order Order = Order + 1 if n.parent then sortKids(n.parent) end end
function P:Dock(d) local n = G(self) n.dock = d if n.parent then dirty(n.parent) end end function P:GetDock() return G(self).dock end
function P:DockMargin(l, t, r, b) local n = G(self) n.ml, n.mt, n.mr, n.mb = l, t, r, b if n.parent then dirty(n.parent) end end function P:GetDockMargin() local n = G(self) return n.ml, n.mt, n.mr, n.mb end
function P:DockPadding(l, t, r, b) local n = G(self) n.pl, n.pt, n.pr, n.pb = l, t, r, b dirty(n) end function P:GetDockPadding() local n = G(self) return n.pl, n.pt, n.pr, n.pb end

local function place(n, x, y, w, h) w, h = max(floor(w), 0), max(floor(h), 0) n.x, n.y = floor(x), floor(y) if n.w ~= w or n.h ~= h then n.p:SetSize(w, h) end end
-- Runs whenever the size changes, and after PerformLayout
local function dockKids(n)
	if n.docking then return end n.docking = true
	local l, t, r, b, fills = n.pl, n.pt, n.w - n.pr, n.h - n.pb, nil
	for _, k in ipairs(n.kids) do
		if k.vis and k.dock ~= 0 and not k.marked then
			local d = k.dock
			if d == 1 then fills = fills or {} fills[#fills + 1] = k
			elseif d == 4 then place(k, l + k.ml, t + k.mt, r - l - k.ml - k.mr, k.h) t = t + k.h + k.mt + k.mb
			elseif d == 5 then place(k, l + k.ml, b - k.mb - k.h, r - l - k.ml - k.mr, k.h) b = b - k.h - k.mt - k.mb
			elseif d == 2 then place(k, l + k.ml, t + k.mt, k.w, b - t - k.mt - k.mb) l = l + k.w + k.ml + k.mr
			elseif d == 3 then place(k, r - k.mr - k.w, t + k.mt, k.w, b - t - k.mt - k.mb) r = r - k.w - k.ml - k.mr end
		end
	end
	if fills then for _, k in ipairs(fills) do place(k, l + k.ml, t + k.mt, r - l - k.ml - k.mr, b - t - k.mt - k.mb) end end
	n.docking = false
end
DockKids = dockKids
local function layout(n)
	if n.inlayout or n.dead then return end
	n.inlayout, n.dirty = true, false
	call(n.p, "PerformLayout", n.w, n.h) dockKids(n)
	n.inlayout = false
end
function P:InvalidateLayout(now) local n = G(self) if now then layout(n) else n.dirty = true end end
function P:SizeToChildren(sw, sh) local n = G(self) local w, h = self:ChildrenSize() self:SetSize(sw and w or n.w, sh and h or n.h) end
function P:ChildrenSize() local n, w, h = G(self), 0, 0 for _, k in ipairs(n.kids) do if k.vis and not k.marked then w, h = max(w, k.x + k.w + (k.dock ~= 0 and k.mr or 0)), max(h, k.y + k.h + (k.dock ~= 0 and k.mb or 0)) end end return w + n.pr, h + n.pb end
local function origin(n) local x, y = 0, 0 while n do x, y = x + n.x, y + n.y n = n.parent end return x, y end
function P:LocalToScreen(x, y) local a, b = origin(G(self)) return a + (x or 0), b + (y or 0) end function P:ScreenToLocal(x, y) local a, b = origin(G(self)) return x - a, y - b end

-- Simple state
for name, key in pairs{MouseInputEnabled = "mouse", KeyboardInputEnabled = "kb", PaintBackgroundEnabled = "pbg", PaintBorderEnabled = "pborder", PaintedManually = "manual", DrawOnTop = "top", Alpha = "alpha", Cursor = "cursor", ContentAlignment = "align", Multiline = "multi", Wrap = "wrap", AllowNonAsciiCharacters = "nonascii", VerticalScrollbarEnabled = "vsb", MaximumCharCount = "maxc", KeyBoardInputEnabled = "kb"} do P["Set" .. name] = function(s, v) G(s)[key] = v end P["Get" .. name] = function(s) return G(s)[key] end P["Is" .. name] = P["Get" .. name] end
P.IsMultiline = P.GetMultiline function P:SetAlpha(a) G(self).alpha = max(min(a, 255), 0) end
function P:SetEnabled(b) G(self).enabled = b end function P:IsEnabled() return G(self).enabled end
function P:NoClipping(b) G(self).noclip = b end function P:MakePopup() local n = G(self) n.popup = true self:MoveToFront() n.mouse, n.kb = true, true FocusN = n end function P:IsPopup() return G(self).popup or false end
function P:DoModal() G(self).modal = true end function P:IsModal() return G(self).modal or false end function P:RequestFocus() FocusN = G(self) end function P:KillFocus() FocusN = nil end function P:HasFocus() return FocusN == G(self) end function P:HasHierarchicalFocus() local f = vgui.GetKeyboardFocus() return f ~= nil and (f == self or f:HasParent(self)) end P.FocusNext, P.FocusPrevious = function() end, function() end
function P:MouseCapture(b) CaptureN = b and G(self) or nil end function P:CursorPos() return self:ScreenToLocal(input.GetCursorPos()) end function P:SetTabPosition() end function P:SetPopupStayAtBack() end function P:ParentToHUD() self:SetParent(World) end function P:SetSkinN() end function P:SetWorldClicker() end function P:IsWorldClicker() return false end function P:SetAutoDelete() end function P:SetFocusTopLevel() end function P:AddText() end function P:SetKeyBoardInputEnabled(b) G(self).kb = b end function P:SetBGColor(r, g, b, a) G(self).bg = {r, g, b, a} end function P:SetFGColor(r, g, b, a) G(self).fg = {r, g, b, a or 255} end function P:GetFGColor() return Color(unpack(G(self).fg)) end function P:SetPaintFunction(f) end function P:DrawFilledRect() surface.DrawRect(0, 0, self:GetSize()) end function P:DrawOutlinedRect() surface.DrawOutlinedRect(0, 0, self:GetSize()) end function P:DrawTexturedRect() surface.DrawTexturedRect(0, 0, self:GetSize()) end function P:SetAllowLua() end function P:SetRenderInScreenshots() end function P:SetSelectable2() end function P:SetDragParent() end function P:SetVerticalScrollbarEnabled() end

-- Text
function P:SetText(t) local n = G(self) t = tostring(t or "") if n.text ~= t then n.text = t n.lines = nil end end function P:GetText() return G(self).text end function P:GetValue() return G(self).text end
function P:SetFontInternal(f) local n = G(self) n.font, n.lines = f, nil end function P:GetFont() return G(self).font end function P:SetTextInset(x, y) local n = G(self) n.ix, n.iy, n.lines = x, y, nil end function P:GetTextInset() local n = G(self) return n.ix, n.iy end
function P:SetWrap(b) local n = G(self) n.wrap, n.lines = b, nil end
local function lines(n)
	local wrapw = n.wrap and n.w - n.ix or 0
	if n.lines and n.lw == wrapw then return n.lines end
	local t = LocalizeText(n.text) local r = {} n.lw = wrapw
	for l in (t .. "\n"):gmatch("([^\n]*)\n") do
		if wrapw > 0 then
			local cur = "" for word, sp in l:gmatch("(%S*)(%s*)") do if word ~= "" or sp ~= "" then local w = FontSize(n.font, cur .. word) if cur ~= "" and w > wrapw then r[#r + 1] = cur cur = word .. sp else cur = cur .. word .. sp end end end r[#r + 1] = cur
		else r[#r + 1] = l end
	end
	n.lines = r return r
end
local function textSize(n) local w, h = 0, 0 local _, lh = FontSize(n.font, "A") for _, l in ipairs(lines(n)) do w = max(w, (FontSize(n.font, l))) h = h + lh end return w, h, lh end
function P:GetTextSize() return textSize(G(self)) end function P:GetContentSize() local n = G(self) if n.class == "Label" or n.class == "TextEntry" or n.class == "RichText" or n.class == "URLLabel" then local w, h = textSize(n) return w + n.ix, h + n.iy end return self:ChildrenSize() end function P:SizeToContents() local w, h = self:GetContentSize() self:SetSize(w, h) end
function P:SetExpensiveShadow(d, c) local n = G(self) n.shadow, n.shadowc = d, c end
-- A label's text that's too wide ends in dots
local function fit(n, l, lw)
	local room = n.w - n.ix if n.class ~= "Label" or n.wrap or lw <= room + 1 or room <= 0 then return l, lw end
	if n.cutl ~= l or n.cutw ~= room or n.cutf ~= n.font then
		n.cutl, n.cutw, n.cutf = l, room, n.font local s = l repeat s = s:gsub("[^\128-\191][\128-\191]*$", "") until s == "" or FontSize(n.font, s .. "...") <= room n.cut = s .. "..."
	end
	return n.cut, (FontSize(n.font, n.cut))
end
local function drawText(n, ox, oy)
	local w, h, lh = textSize(n) local a = n.align local col = (a - 1) % 3 local row = floor((a - 1) / 3) local y = oy + (row == 2 and n.iy or row == 1 and (n.h - h) / 2 or n.h - h - n.iy)
	for _, l in ipairs(lines(n)) do local lw = FontSize(n.font, l) l, lw = fit(n, l, lw) local x = ox + (col == 0 and n.ix or col == 1 and (n.w - lw) / 2 + n.ix / 2 or n.w - lw - n.ix) if n.shadow and n.shadow > 0 and n.shadowc then local c = n.shadowc g_text(n.font:lower(), l, floor(x) + n.shadow, floor(y) + n.shadow, c.r, c.g, c.b, c.a or 255) end g_text(n.font:lower(), l, floor(x), floor(y), n.fg[1], n.fg[2], n.fg[3], n.fg[4]) y = y + lh end
end
-- TextEntry and RichText
function P:SetCaretPos(i) G(self).caret = i end function P:GetCaretPos() return G(self).caret or 0 end function P:SelectAll() end P.SelectAllText, P.SelectAllOnFocus, P.SetSelectAllOnFocus, P.SelectNone, P.GotoTextEnd, P.GotoTextStart, P.ResetAllFades, P.SetToFullHeight, P.InsertFade, P.SelectText, P.SetUnderlineFont = P.SelectAll, P.SelectAll, P.SelectAll, P.SelectAll, P.SelectAll, P.SelectAll, P.SelectAll, P.SelectAll, P.SelectAll, P.SelectAll, P.SelectAll
function P:DrawTextEntryText(c) local n = G(self) n.fg = {c.r, c.g, c.b, c.a or 255} local o = n.align n.align = n.multi and 7 or 4 local x, y = origin(n) n.ix = 3 drawText(n, x, y) n.align = o end function P:AppendText(t) local n = G(self) n.text, n.lines = n.text .. t, nil end function P:InsertColorChange(r, g, b, a) G(self).fg = {r, g, b, a} end function P:GetNumLines() return #lines(G(self)) end
-- ModelImage and HTML
function P:SetModel(m, skin, bg) G(self).model = m end function P:SetSpawnIcon() end function P:RebuildSpawnIcon() end P.RebuildSpawnIconEx = P.RebuildSpawnIcon function P:SetHTML() end P.OpenURL, P.RunJavascript, P.QueueJavascript, P.Call, P.StopLoading, P.Refresh, P.SetAllowLua2, P.NewObject, P.NewObjectCallback, P.GoBack, P.GoForward = P.SetHTML, P.SetHTML, P.SetHTML, P.SetHTML, P.SetHTML, P.SetHTML, P.SetHTML, P.SetHTML, P.SetHTML, P.SetHTML, P.SetHTML function P:IsLoading() return false end function P:SetPlayer() end function P:SetSteamID() end

-- 2D drawing, in absolute coordinates
local OX, OY, AM, PAM, DC, TC, TP, Font, M2 = 0, 0, 1, 1, {255, 255, 255, 255}, {255, 255, 255, 255}, {0, 0}, "DermaDefault", nil
local Fonts = {}
function surface.CreateFont(n, t) Fonts[n:lower()] = t __font(n:lower(), t.font or "Arial", t.size or 13, t.weight or 500, t.italic or false, t.outline or false, t.shadow or false) end
local SizeCache = {} function FontSize(f, t) local k = f .. "\0" .. t local c = SizeCache[k] if not c then c = {__textsize(f:lower(), t)} SizeCache[k] = c end return c[1], c[2] end
surface.GetHUDFont = nil
local function col(r, g, b, a) if type(r) == "table" then return {r.r, r.g, r.b, r.a or 255} end return {r, g, b, a or 255} end
function surface.SetDrawColor(...) DC = col(...) end function surface.GetDrawColor() return Color(unpack(DC)) end function surface.SetAlphaMultiplier(a) AM = a end function surface.GetAlphaMultiplier() return AM end
function surface.SetMaterial(m) M2 = m end function surface.SetTexture(id) M2 = type(id) == "table" and id or nil end function surface.GetTextureID(n) return Material(n) end draw = nil surface.GetTextureNameByID = function() return "" end surface.GetTextureSize = function(m) if type(m) == "table" then return m:Width(), m:Height() end return 32, 32 end
local function A(c) return c[4] * AM * PAM end
function surface.DrawRect(x, y, w, h) g_rect(x + OX, y + OY, w, h, DC[1], DC[2], DC[3], A(DC)) end
function surface.DrawOutlinedRect(x, y, w, h, t) t = t or 1 surface.DrawRect(x, y, w, t) surface.DrawRect(x, y + h - t, w, t) surface.DrawRect(x, y + t, t, h - t * 2) surface.DrawRect(x + w - t, y + t, t, h - t * 2) end
function surface.DrawTexturedRectUV(x, y, w, h, u0, v0, u1, v1) g_texrect(MatId(M2), x + OX, y + OY, w, h, u0, v0, u1, v1, 0, DC[1], DC[2], DC[3], A(DC)) end
function surface.DrawTexturedRect(x, y, w, h) surface.DrawTexturedRectUV(x, y, w, h, 0, 0, 1, 1) end
function surface.DrawTexturedRectRotated(x, y, w, h, r) g_texrect(MatId(M2), x + OX - w / 2, y + OY - h / 2, w, h, 0, 0, 1, 1, r, DC[1], DC[2], DC[3], A(DC)) end
function surface.DrawLine(a, b, c, d) g_line2d(a + OX, b + OY, c + OX, d + OY, DC[1], DC[2], DC[3], A(DC)) end
function surface.DrawPoly(t) local a = A(DC) for _, v in ipairs(t) do g_vert(v.x + OX, v.y + OY, 0, v.u or 0, v.v or 0, DC[1], DC[2], DC[3], a) end g_prims(MatId(M2), 3, false) end
function surface.DrawCircle(x, y, r, cr, g, b, a) local c = col(cr, g, b, a) local px, py for i = 0, 32 do local t = i / 32 * math.pi * 2 local nx, ny = x + math.cos(t) * r, y + math.sin(t) * r if px then g_line2d(px + OX, py + OY, nx + OX, ny + OY, c[1], c[2], c[3], A(c)) end px, py = nx, ny end end
function surface.SetFont(f) Font = f end function surface.GetTextSize(t) t = LocalizeText(tostring(t)) local w, h = 0, 0 for l in (t .. "\n"):gmatch("([^\n]*)\n") do local a, b = FontSize(Font, l) w, h = max(w, a), h + b end return w, h end
function surface.SetTextColor(...) TC = col(...) end function surface.GetTextColor() return Color(unpack(TC)) end function surface.SetTextPos(x, y) TP = {x, y} end function surface.GetTextPos() return unpack(TP) end
function surface.DrawText(t) t = LocalizeText(tostring(t)) g_text(Font:lower(), t, TP[1] + OX, TP[2] + OY, TC[1], TC[2], TC[3], A(TC)) TP[1] = TP[1] + FontSize(Font, t) end
function surface.ScreenWidth() return ScrW() end function surface.ScreenHeight() return ScrH() end function surface.SetClipRect() end surface.DrawTexturedRectStub = nil surface.GetScissorRect = function() return false, 0, 0, ScrW(), ScrH() end surface.GetPanelPaintState = function() return {translate_x = OX, translate_y = OY, scissor_enabled = false, scissor_left = 0, scissor_top = 0, scissor_right = ScrW(), scissor_bottom = ScrH()} end

-- Frame
local function think(n)
	if n.marked then return end
	if n.p.AnimationThink then call(n.p, "AnimationThink") end
	if n.vis then call(n.p, "Think") for _, k in ipairs{unpack(n.kids)} do think(k) end end
end
local function layoutAll(n) if not n.vis then return end if n.dirty then layout(n) end for _, k in ipairs{unpack(n.kids)} do layoutAll(k) end end
local function paint(n, x, y, l, t, r, b, am, hidden)
	if not (n.vis or hidden) or n.marked then return end
	x, y, am = x + n.x, y + n.y, am * n.alpha / 255
	if not n.noclip then l, t, r, b = max(l, x), max(t, y), min(r, x + n.w), min(b, y + n.h) if r <= l or b <= t then return end end
	local ox, oy, pam = OX, OY, PAM OX, OY, PAM = x, y, am g_clip(l, t, r, b)
	local stop = call(n.p, "Paint", n.w, n.h)
	if not stop then
		if n.pbg and n.bg[4] and n.bg[4] > 0 then g_rect(x, y, n.w, n.h, n.bg[1], n.bg[2], n.bg[3], n.bg[4] * am) end
		if n.class == "Label" or n.class == "RichText" or n.class == "URLLabel" then if n.text ~= "" then local a = n.fg[4] n.fg[4] = a * am drawText(n, x, y) n.fg[4] = a end elseif n.class == "ModelImage" and n.model then g_icon(__model(n.model), x, y, n.w, n.h, am) end
	end
	for _, k in ipairs{unpack(n.kids)} do if not k.manual then paint(k, x, y, l, t, r, b, am) OX, OY, PAM = x, y, am end end
	g_clip(l, t, r, b) call(n.p, "PaintOver", n.w, n.h)
	OX, OY, PAM = ox, oy, pam
end
function P:PaintManual() local n = G(self) local x, y = 0, 0 if n.parent then x, y = origin(n.parent) end paint(n, x, y, 0, 0, ScrW(), ScrH(), 1, true) g_clip(0, 0, ScrW(), ScrH()) end function P:PaintAt(x, y) local n = G(self) local a, b = n.x, n.y n.x, n.y = x, y paint(n, 0, 0, 0, 0, ScrW(), ScrH(), 1, true) n.x, n.y = a, b g_clip(0, 0, ScrW(), ScrH()) end
function VGUIThink()
	local wn = G(World)
	local d = Doomed Doomed = {} for _, n in ipairs(d) do kill(n) end
	think(wn) for _ = 1, 3 do layoutAll(wn) end
end
function VGUIPaint() OX, OY, AM, PAM = 0, 0, 1, 1 for _, n in ipairs{unpack(G(World).kids)} do if not n.manual then paint(n, 0, 0, 0, 0, ScrW(), ScrH(), 1) end end end

-- Input
local MX, MY, Keys = 0, 0, {}
function input.GetCursorPos() return MX, MY end gui.MousePos, gui.MouseX, gui.MouseY = input.GetCursorPos, function() return MX end, function() return MY end function input.SetCursorPos() end gui.SetMousePos = input.SetCursorPos
function input.IsMouseDown(k) return Keys[k] or false end input.IsKeyDown, input.IsButtonDown = input.IsMouseDown, input.IsMouseDown input.WasKeyPressed, input.WasMousePressed, input.WasKeyReleased, input.WasMouseDoublePressed = function() return false end, function() return false end, function() return false end, function() return false end
function input.IsShiftDown() return Keys[79] or Keys[80] or false end function input.IsControlDown() return Keys[83] or Keys[84] or false end input.LookupBinding = function() end input.LookupKeyBinding = input.LookupBinding input.GetKeyName = function(k) return tostring(k) end input.GetKeyCode = function() return 0 end input.StartKeyTrapping = input.LookupBinding input.CheckKeyTrapping = input.LookupBinding input.IsKeyTrapping = function() return false end input.SelectWeapon = input.LookupBinding input.GetAnalogValue = function() return 0 end
function gui.IsGameUIVisible() return false end function gui.EnableScreenClicker() end function gui.OpenURL(u) __openurl(u) end gui.HideGameUI, gui.ActivateGameUI, gui.InternalCursorMoved, gui.InternalMousePressed = gui.EnableScreenClicker, gui.EnableScreenClicker, gui.EnableScreenClicker, gui.EnableScreenClicker gui.IsConsoleVisible = gui.IsGameUIVisible
local function hit(n, x, y) if not n.vis or n.marked or n.manual then return end x, y = x - n.x, y - n.y if not (x >= 0 and y >= 0 and x < n.w and y < n.h) then return end if not n.mouse then return end for i = #n.kids, 1, -1 do local r = hit(n.kids[i], x, y) if r then return r end end return n.p.TestHover == nil and n or n end
function MouseMove(x, y) MX, MY = x, y local h for i = #G(World).kids, 1, -1 do h = hit(G(World).kids[i], x, y) if h then break end end if h ~= HoverN then local o = HoverN HoverN = h if o and not o.dead then call(o.p, "OnCursorExited") if ChangeTooltip then ProtectedCall(EndTooltip, o.p) end end if h then call(h.p, "OnCursorEntered") if ChangeTooltip then ProtectedCall(ChangeTooltip, h.p) end end end local t = CaptureN or h if t and not t.dead then call(t.p, "OnCursorMoved", t.p:ScreenToLocal(x, y)) end end
-- Things move under a still mouse
function Rehover() if MX >= 0 and MY >= 0 and (MX > 0 or MY > 0) then local h for i = #G(World).kids, 1, -1 do h = hit(G(World).kids[i], MX, MY) if h then break end end if h ~= HoverN then MouseMove(MX, MY) end end end
function MouseButton(b, down) Keys[b] = down or nil local t = CaptureN or HoverN if not t or t.dead then return end if down then if hook then hook.Run("VGUIMousePressed", t.p, b) end call(t.p, "OnMousePressed", b) else call(t.p, "OnMouseReleased", b) end end
function MouseWheel(d) local n = HoverN while n do if n.p.OnMouseWheeled and call(n.p, "OnMouseWheeled", d) then return end n = n.parent end end
local methods = getmetatable(P) setmetatable(P, {__index = function(_, k) if type(k) == "string" and k:find("^[GSI]%w+[tsd]%u") and not k:find("^Set$") then Missing("Panel:" .. k) end end})
