from django.contrib import admin

from .form import UsersAdminForm
from .models import (
    Availability, Document, Jaringan, LatencyHistory, MetadataXmlPath,
    Permissions, Provinsi, RefreshTokens, RolePermissions, Roles, SequelizeMigration,
    Stasiun, StasiunHistory, Upt, Users
)


admin.site.site_header = 'Station Quality Administration'
admin.site.site_title = 'Station Quality Admin'
admin.site.index_title = 'Manage station data and dashboard access'
admin.site.empty_value_display = 'Not recorded'
admin.site.site_url = None


class ViewOnlyAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Document)
class DocumentAdmin(ViewOnlyAdmin):
    # Express manages the file and its database row together.
    list_display = ('file_name', 'stasiun', 'uploaded_at')
    list_select_related = ('stasiun',)
    search_fields = ('file_name', 'description', 'stasiun__kode_stasiun')
    date_hierarchy = 'uploaded_at'


@admin.register(Availability)
class AvailabilityAdmin(admin.ModelAdmin):
    list_display = ('availability_id', 'stasiun', 'tanggal', 'nilai_availability')
    list_filter = ('tanggal',)
    list_select_related = ('stasiun',)
    ordering = ('-tanggal', '-pk')
    search_fields = ('stasiun__kode_stasiun',)
    date_hierarchy = 'tanggal'

@admin.register(Jaringan)
class JaringanAdmin(admin.ModelAdmin):
    list_display = ('jaringan_id', 'nama_jaringan')
    search_fields = ('nama_jaringan',)

@admin.register(LatencyHistory)
class LatencyHistoryAdmin(admin.ModelAdmin):
    list_display = ('id', 'sta', 'ipaddr', 'net', 'time_from_api', 'recorded_at', 'provin')
    list_filter = ('net', 'provin', 'time_from_api', 'recorded_at')
    search_fields = ('sta', 'ipaddr', 'location', 'uptbmkg')
    date_hierarchy = 'recorded_at'
    fieldsets = (
        ('Station and snapshot', {'fields': ('sta', 'net', 'ipaddr', 'time_from_api', 'recorded_at')}),
        ('Location', {'fields': ('location', 'provin', 'uptbmkg', ('latitude', 'longitude'))}),
        ('Channel readings', {'fields': tuple((f'ch{i}', f'latency{i}') for i in range(1, 7))}),
    )

@admin.register(MetadataXmlPath)
class MetadataXmlPathAdmin(admin.ModelAdmin):
    list_display = ('path', 'updated_at')
    list_filter = ('updated_at',)
    search_fields = ('path',)

@admin.register(SequelizeMigration)
class SequelizeMigrationAdmin(ViewOnlyAdmin):
    list_display = ('name',)
    search_fields = ('name',)

@admin.register(Permissions)
class PermissionsAdmin(admin.ModelAdmin):
    list_display = ('permission_id', 'permission_name', 'description')
    search_fields = ('permission_name', 'description')

@admin.register(Provinsi)
class ProvinsiAdmin(admin.ModelAdmin):
    list_display = ('provinsi_id', 'nama_provinsi')
    search_fields = ('nama_provinsi',)

@admin.register(RefreshTokens)
class RefreshTokensAdmin(admin.ModelAdmin):
    list_display = ('token_id', 'user', 'expires_at', 'created_at')
    list_filter = ('expires_at', 'created_at')
    search_fields = ('token', 'user__username')

@admin.register(RolePermissions)
class RolePermissionsAdmin(admin.ModelAdmin):
    list_display = ('role', 'permission')
    list_filter = ('role', 'permission')

@admin.register(Roles)
class RolesAdmin(admin.ModelAdmin):
    list_display = ('role_id', 'role_name', 'description')
    search_fields = ('role_name', 'description')

@admin.register(Stasiun)
class StasiunAdmin(admin.ModelAdmin):
    list_display = ('stasiun_id', 'kode_stasiun', 'net', 'provinsi', 'upt', 'jaringan', 'status', 'tahun_instalasi', 'updated_at')
    list_filter = ('status', 'net', 'provinsi', 'jaringan', 'upt', 'tahun_instalasi', 'prioritas')
    search_fields = (
        'kode_stasiun', 'lokasi', 'keterangan', 'accelerometer', 'digitizer_komunikasi',
        'sensor_broadband', 'sensor_accelerometer',
    )
    fieldsets = (
        ('Station identity', {'fields': (('kode_stasiun', 'net'), ('status', 'prioritas'), 'tahun_instalasi')}),
        ('Location and responsibility', {
            'fields': ('lokasi', ('lintang', 'bujur', 'elevasi'), 'provinsi', 'upt', 'jaringan'),
        }),
        ('Instruments and communications', {
            'fields': (
                'accelerometer', 'digitizer_komunikasi', 'sensor_broadband', 'sensor_accelerometer',
                'penggantian_terakhir_alat',
            ),
        }),
        ('Shelter', {
            'fields': (
                ('tipe_shelter', 'lokasi_shelter'), ('penjaga_shelter', 'kondisi_shelter'),
                'assets_shelter', 'access_shelter', 'photo_shelter',
            ),
        }),
        ('Notes and audit information', {'fields': ('keterangan', 'updated_at')}),
    )
    readonly_fields = ('sensor_broadband', 'sensor_accelerometer', 'updated_at')
    list_select_related = ('provinsi', 'upt', 'jaringan')

    def save_model(self, request, obj, form, change):
        if change:
            # Keep concurrent SLMON updates and let MySQL set updated_at.
            obj.save(update_fields=form.changed_data)
        else:
            super().save_model(request, obj, form, change)

@admin.register(StasiunHistory)
class StasiunHistoryAdmin(admin.ModelAdmin):
    list_display = (
        'history_id', 'stasiun', 'status', 'channel', 'location_code', 'sensor_name',
        'digitizer_name', 'start_date', 'end_date',
    )
    list_select_related = ('stasiun',)
    list_filter = ('status', 'start_date', 'end_date')
    search_fields = ('stasiun__kode_stasiun', 'sensor_name', 'digitizer_name', 'channel', 'location_code')
    date_hierarchy = 'start_date'
    fieldsets = (
        ('Instrument identity', {
            'fields': ('stasiun', ('channel', 'location_code'), 'sensor_name', 'digitizer_name'),
        }),
        ('Installation period', {'fields': (('start_date', 'end_date'), 'status', 'created_at')}),
        ('Coordinates', {'fields': (('latitude', 'longitude', 'elevation'),)}),
        ('Response and sampling', {
            'fields': (('sampling_rate', 'input_unit', 'total_gain'), 'paz', 'response_path'),
        }),
    )

@admin.register(Upt)
class UptAdmin(admin.ModelAdmin):
    list_display = ('upt_id', 'nama_upt', 'status')
    list_filter = ('status',)
    search_fields = ('nama_upt',)


@admin.register(Users)
class UsersAdmin(admin.ModelAdmin):
    form = UsersAdminForm

    list_display = ('user_id', 'username', 'email', 'role', 'upt', 'is_active', 'status')
    list_filter = ('is_active', 'status', 'role', 'created_at')
    search_fields = ('username', 'email')

    list_select_related = ('role', 'upt')
    fieldsets = (
        ('Account', {'fields': ('username', 'email', 'password_hash')}),
        ('Access', {'fields': ('role', 'upt', 'is_active', 'status')}),
        ('Timestamps', {'fields': ('created_at', 'updated_at')}),
    )
