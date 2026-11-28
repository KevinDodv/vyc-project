from django.apps import AppConfig


class OperationsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "operations"
    verbose_name = "Nhập xuất và sản xuất (PH2, PH4)"

    def ready(self) -> None:
        # Import trong ready(): model chỉ nạp được sau khi Django dựng xong danh sách app.
        from catalog.services import materials, suppliers
        from operations.services import hooks

        # `catalog` không import ngược lên `operations` nên BR-21 đi qua hook.
        suppliers.register_supplier_in_use_check(hooks.supplier_has_stock)
        materials.register_grade_in_use_check(hooks.grade_has_stock)
