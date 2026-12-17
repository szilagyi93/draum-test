"""Generate original UE material assets once, in the editor commandlet."""
import unreal as u
tools = u.AssetToolsHelpers.get_asset_tools()
lib = u.MaterialEditingLibrary
for name, glow, rough, metal in [('Shell',0.0,0.31,0.54),('Wet',0.0,0.14,0.62),('Tube',5.0,0.32,0.1),('Core',14.0,0.3,0.1)]:
    path = '/Game/Club/' + name
    if u.EditorAssetLibrary.does_asset_exist(path):
        continue
    mat = tools.create_asset(name, '/Game/Club', u.Material, u.MaterialFactoryNew())
    color = lib.create_material_expression(mat,u.MaterialExpressionVectorParameter,-550,0)
    color.set_editor_property('parameter_name','Tint')
    color.set_editor_property('default_value',u.LinearColor(1,1,1,1))
    prop = u.MaterialProperty
    def scalar(value, y):
        m = lib.create_material_expression(mat,u.MaterialExpressionConstant,-560,y)
        m.set_editor_property('r',value)
        return m
    assert lib.connect_material_property(color,'',prop.MP_BASE_COLOR)
    assert lib.connect_material_property(scalar(rough,260),'',prop.MP_ROUGHNESS)
    assert lib.connect_material_property(scalar(metal,390),'',prop.MP_METALLIC)
    if glow:
        mul = lib.create_material_expression(mat,u.MaterialExpressionMultiply,-250,-200)
        assert lib.connect_material_expressions(color,'',mul,'A')
        assert lib.connect_material_expressions(scalar(glow,-200),'',mul,'B')
        assert lib.connect_material_property(mul,'',prop.MP_EMISSIVE_COLOR)
    lib.recompile_material(mat)
    assert u.EditorAssetLibrary.save_loaded_asset(mat,False)
u.log('OVERKILL_MATERIALS_OK')
