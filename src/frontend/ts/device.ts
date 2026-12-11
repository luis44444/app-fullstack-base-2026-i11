interface NuevoDispositivo {
    name: string;
    description: string;
    type: number;
    state: number;
}

interface DatosDispositivo extends NuevoDispositivo {
    id: number;
}

class Dispositivo {
    public id: number;
    public name: string;
    public description: string;
    public type: number;
    protected state: number;

    constructor(id: number, name: string, description: string, type: number, state: number) {
        this.id = id;
        this.name = name;
        this.description = description;
        this.type = type;
        this.state = state;
    }

    public obtenerEstado(): number {
        return this.state;
    }
}
